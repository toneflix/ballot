import { RpcTarget } from 'cloudflare:workers';
import type {
  BallotDefinition,
  Commitment,
  CommitOutcome,
  LedgerSnapshot,
  Page,
  PageRequest,
  PublishedBallot,
  ReceiptProof,
  SignedCommitment,
  TallyRow,
} from '@ballot/app';
import { CommitmentWire, Pagination } from '@ballot/app';
import { domainCore } from '../domain/domain-core';
import { WasmResultsCrypto } from '../domain/wasm-results-crypto';

export interface ResultsDeskEnv {
  FILES: R2Bucket;
  RESULT_SIGNING_KEY: string;
}

type CommitmentRow = {
  sequence: number;
  body: string;
  signature: string;
};

interface DefinitionBody {
  offices: Array<{
    id: string;
    title: string;
    seats: number;
    allow_abstain: boolean;
    position: number;
    candidates: Array<{ id: string; name: string; photo_key: string | null }>;
  }>;
}

const VIEWER_TAG = 'viewer';
const TALLIES_TAG = 'tallies';

/**
 * The results side of a ballot box Durable Object. It reads the voting tables (definition, ballots,
 * receipts, tallies) without writing them, signs commitments into its own table, copies each to R2,
 * and pushes turnout and tallies to live viewers over hibernating WebSockets. Callers reach it over RPC
 * through the ballot box's `results()` method.
 */
export class ResultsDesk extends RpcTarget {
  /** Rows read per query while hashing or recounting the whole box. */
  static readonly SCAN_BATCH = 1000;
  /** Live pushes are batched so a watcher cannot pair one cast with one change. */
  static readonly BROADCAST_DELAY_MS = 10_000;
  static readonly MAX_VIEWERS = 2000;

  private sealed: boolean;
  private pendingBroadcast: ReturnType<typeof setTimeout> | null = null;
  private finalReceipts: string[] | null = null;

  constructor(
    private readonly ctx: DurableObjectState,
    private readonly env: ResultsDeskEnv,
  ) {
    super();
    const sql = ctx.storage.sql;
    sql.exec(`CREATE TABLE IF NOT EXISTS commitments (
      sequence INTEGER PRIMARY KEY,
      is_final INTEGER NOT NULL,
      body TEXT NOT NULL,
      signature TEXT NOT NULL
    )`);
    sql.exec(
      'CREATE TABLE IF NOT EXISTS results_seal (id INTEGER PRIMARY KEY CHECK (id = 1), sealed_at TEXT NOT NULL)',
    );
    this.sealed = sql.exec('SELECT 1 FROM results_seal').toArray().length > 0;
  }

  /** True once closing began. The voting side refuses casts from then on. */
  isClosed(): boolean {
    return this.sealed;
  }

  snapshot(): LedgerSnapshot {
    return {
      ballotCount: this.ballotCount(),
      tallies: this.tallies(),
      definition: this.definition(),
      latest: this.latest(),
      closed: this.sealed,
    };
  }

  /** Everything up to the insert runs without an await, so no cast lands in between. */
  async commit(electionId: string, final: boolean, includeTallies: boolean): Promise<CommitOutcome> {
    const latest = this.latest();
    if (latest?.commitment.isFinal) {
      if (final) {
        await this.archive(latest);

        return { status: 'signed', signed: latest };
      }

      return { status: 'skipped' };
    }

    if (final) {
      this.seal();
    } else if (this.sealed) {
      return { status: 'skipped' };
    }

    const ballotCount = this.ballotCount();
    if (!final && (ballotCount === 0 || latest?.commitment.ballotCount === ballotCount)) {
      return { status: 'skipped' };
    }

    const tallies = this.tallies();
    if (final && !this.recountMatches(tallies, ballotCount)) {
      return { status: 'mismatch' };
    }

    const core = domainCore();
    const commitment: Commitment = {
      electionId,
      sequence: (latest?.commitment.sequence ?? 0) + 1,
      ballotCount,
      ballotRoot: final ? core.merkleRoot(JSON.stringify(this.scan('ballots', 'id', 'leaf_hash'))) : null,
      receiptRoot: final ? core.merkleRoot(JSON.stringify(this.receiptLeaves())) : null,
      tallies: final || includeTallies ? tallies : [],
      isFinal: final,
      publishedAt: new Date().toISOString(),
    };
    const signed = { commitment, signature: new WasmResultsCrypto(this.env.RESULT_SIGNING_KEY).sign(commitment) };

    this.ctx.storage.sql.exec(
      'INSERT INTO commitments (sequence, is_final, body, signature) VALUES (?, ?, ?, ?)',
      commitment.sequence,
      final ? 1 : 0,
      JSON.stringify(commitment),
      signed.signature,
    );
    this.broadcast();
    await this.archive(signed);

    return { status: 'signed', signed };
  }

  commitments(page: PageRequest): Page<SignedCommitment> {
    const after = Number(page.cursor ?? 0) || 0;
    const rows = this.ctx.storage.sql
      .exec<CommitmentRow>(
        'SELECT sequence, body, signature FROM commitments WHERE sequence > ? ORDER BY sequence LIMIT ?',
        after,
        page.limit + 1,
      )
      .toArray();

    return Pagination.fromRows(rows.map(ResultsDesk.toSigned), page, (signed) => String(signed.commitment.sequence));
  }

  ballots(page: PageRequest): Page<PublishedBallot> {
    if (!this.hasTable('ballots')) {
      return { items: [], nextCursor: null };
    }

    const rows = this.ctx.storage.sql
      .exec<{ id: string; choices: string; leaf_hash: string }>(
        'SELECT id, choices, leaf_hash FROM ballots WHERE id > ? ORDER BY id LIMIT ?',
        page.cursor ?? '',
        page.limit + 1,
      )
      .toArray();

    return Pagination.fromRows(
      rows.map((row) => ({
        id: row.id,
        choices: (JSON.parse(row.choices) as Array<{ office_id: string; candidate_id: string | null }>).map(
          (choice) => ({ officeId: choice.office_id, candidateId: choice.candidate_id }),
        ),
        leafHash: row.leaf_hash,
      })),
      page,
    );
  }

  receipts(page: PageRequest): Page<string> {
    if (!this.hasTable('receipts')) {
      return { items: [], nextCursor: null };
    }

    const rows = this.ctx.storage.sql
      .exec<{ receipt_hash: string }>(
        'SELECT receipt_hash FROM receipts WHERE receipt_hash > ? ORDER BY receipt_hash LIMIT ?',
        page.cursor ?? '',
        page.limit + 1,
      )
      .toArray()
      .map((row) => row.receipt_hash);

    return Pagination.fromRows(rows, page, (hash) => hash);
  }

  proveReceipt(receiptHash: string): ReceiptProof | null {
    const final = this.latest()?.commitment;
    if (!final?.isFinal || !final.receiptRoot) {
      return null;
    }

    this.finalReceipts ??= this.receiptLeaves();
    const proof = JSON.parse(domainCore().merkleProof(JSON.stringify(this.finalReceipts), receiptHash)) as {
      leaf: string;
      index: number;
      tree_size: number;
      path: string[];
    } | null;

    return (
      proof && {
        receiptHash: proof.leaf,
        index: proof.index,
        treeSize: proof.tree_size,
        path: proof.path,
        sequence: final.sequence,
        receiptRoot: final.receiptRoot,
      }
    );
  }

  /** Upgrades a request to a live viewer socket; `showTallies` is decided by the API from the election's settings. */
  acceptViewer(showTallies: boolean): Response {
    if (this.ctx.getWebSockets(VIEWER_TAG).length >= ResultsDesk.MAX_VIEWERS) {
      return new Response('Too many live viewers; reload the page to see current results.', { status: 503 });
    }

    const [client, server] = Object.values(new WebSocketPair()) as [WebSocket, WebSocket];
    this.ctx.acceptWebSocket(server, showTallies ? [VIEWER_TAG, TALLIES_TAG] : [VIEWER_TAG]);
    server.send(this.livePayload(showTallies));

    return new Response(null, { status: 101, webSocket: client });
  }

  /** Called after each accepted ballot; viewers hear about it within the broadcast delay. */
  ballotCast(): void {
    this.pendingBroadcast ??= setTimeout(() => {
      this.pendingBroadcast = null;
      this.broadcast();
    }, ResultsDesk.BROADCAST_DELAY_MS);
  }

  viewerClosed(socket: WebSocket, code: number): void {
    const echo = code === 1000 || (code >= 3000 && code <= 4999) ? code : 1000;

    try {
      socket.close(echo, 'closing');
    } catch {
      // Already closed.
    }
  }

  /** Drops any pending push and closes every live viewer. */
  disconnectViewers(): void {
    if (this.pendingBroadcast !== null) {
      clearTimeout(this.pendingBroadcast);
      this.pendingBroadcast = null;
    }

    for (const socket of this.ctx.getWebSockets(VIEWER_TAG)) {
      this.viewerClosed(socket, 1000);
    }
  }

  private broadcast(): void {
    const sockets = this.ctx.getWebSockets(VIEWER_TAG);
    if (sockets.length === 0) {
      return;
    }

    const withTallies = this.livePayload(true);
    const turnoutOnly = this.sealed ? withTallies : this.livePayload(false);

    for (const socket of sockets) {
      try {
        socket.send(this.ctx.getTags(socket).includes(TALLIES_TAG) ? withTallies : turnoutOnly);
      } catch {
        this.viewerClosed(socket, 1011);
      }
    }
  }

  private livePayload(showTallies: boolean): string {
    const latest = this.latest();

    return JSON.stringify({
      ballot_count: this.ballotCount(),
      tallies: showTallies || this.sealed ? this.tallies().map(CommitmentWire.tally) : null,
      latest_sequence: latest?.commitment.sequence ?? null,
      closed: this.sealed,
    });
  }

  private seal(): void {
    if (!this.sealed) {
      this.ctx.storage.sql.exec(
        'INSERT OR IGNORE INTO results_seal (id, sealed_at) VALUES (1, ?)',
        new Date().toISOString(),
      );
      this.sealed = true;
    }
  }

  private async archive(signed: SignedCommitment): Promise<void> {
    const { electionId, sequence } = signed.commitment;

    await this.env.FILES.put(
      `elections/${electionId}/commitments/${String(sequence).padStart(6, '0')}.json`,
      JSON.stringify({ commitment: CommitmentWire.toDomain(signed.commitment), signature: signed.signature }),
      { httpMetadata: { contentType: 'application/json' } },
    );
  }

  private ballotCount(): number {
    if (!this.hasTable('ballots')) {
      return 0;
    }

    return this.ctx.storage.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM ballots').one().n;
  }

  private tallies(): TallyRow[] {
    if (!this.hasTable('tallies')) {
      return [];
    }

    return this.ctx.storage.sql
      .exec<{ office_id: string; candidate_id: string | null; count: number }>(
        'SELECT office_id, candidate_id, count FROM tallies ORDER BY office_id, candidate_id',
      )
      .toArray()
      .map((row) => ({ officeId: row.office_id, candidateId: row.candidate_id, count: row.count }));
  }

  private definition(): BallotDefinition | null {
    if (!this.hasTable('definition')) {
      return null;
    }

    const row = this.ctx.storage.sql.exec<{ body: string }>('SELECT body FROM definition WHERE id = 1').toArray()[0];
    if (!row) {
      return null;
    }

    const body = JSON.parse(row.body) as DefinitionBody;

    return {
      offices: body.offices.map((office) => ({
        id: office.id,
        title: office.title,
        seats: office.seats,
        allowAbstain: office.allow_abstain,
        position: office.position,
        candidates: office.candidates.map((candidate) => ({
          id: candidate.id,
          name: candidate.name,
          photoKey: candidate.photo_key,
        })),
      })),
    };
  }

  private latest(): SignedCommitment | null {
    const row = this.ctx.storage.sql
      .exec<CommitmentRow>('SELECT sequence, body, signature FROM commitments ORDER BY sequence DESC LIMIT 1')
      .toArray()[0];

    return row ? ResultsDesk.toSigned(row) : null;
  }

  /** Recounts every ballot with the domain core, one batch at a time, and compares with the running tallies. */
  private recountMatches(tallies: TallyRow[], ballotCount: number): boolean {
    const receiptCount = this.hasTable('receipts')
      ? this.ctx.storage.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM receipts').one().n
      : 0;
    if (receiptCount !== ballotCount) {
      return false;
    }

    const counts = new Map<string, number>();
    const key = (officeId: string, candidateId: string | null) => `${officeId}\u0000${candidateId ?? ''}`;
    let cursor = '';

    while (this.hasTable('ballots')) {
      const rows = this.ctx.storage.sql
        .exec<{ id: string; choices: string }>(
          'SELECT id, choices FROM ballots WHERE id > ? ORDER BY id LIMIT ?',
          cursor,
          ResultsDesk.SCAN_BATCH,
        )
        .toArray();
      const batch = rows.map((row) => ({ id: row.id, choices: JSON.parse(row.choices) }));
      const recount = JSON.parse(domainCore().recount(JSON.stringify(batch))) as Array<{
        office_id: string;
        candidate_id: string | null;
        count: number;
      }>;

      for (const row of recount) {
        const id = key(row.office_id, row.candidate_id);
        counts.set(id, (counts.get(id) ?? 0) + row.count);
      }
      if (rows.length < ResultsDesk.SCAN_BATCH) {
        break;
      }
      cursor = rows.at(-1)?.id ?? cursor;
    }

    const stored = tallies.filter((row) => row.count > 0);

    return (
      stored.length === counts.size &&
      stored.every((row) => counts.get(key(row.officeId, row.candidateId)) === row.count)
    );
  }

  private receiptLeaves(): string[] {
    return this.scan('receipts', 'receipt_hash', 'receipt_hash');
  }

  /**
   * Reads one column of a table in key order, in bounded batches. The Merkle root needs every leaf at
   * once: 64 bytes a ballot, about 6 MB for 100,000 ballots.
   */
  private scan(table: 'ballots' | 'receipts', key: string, column: string): string[] {
    if (!this.hasTable(table)) {
      return [];
    }

    const values: string[] = [];
    let cursor = '';

    while (true) {
      const rows = this.ctx.storage.sql
        .exec<Record<string, string>>(
          `SELECT ${key} AS k, ${column} AS v FROM ${table} WHERE ${key} > ? ORDER BY ${key} LIMIT ?`,
          cursor,
          ResultsDesk.SCAN_BATCH,
        )
        .toArray();
      values.push(...rows.map((row) => row.v as string));
      if (rows.length < ResultsDesk.SCAN_BATCH) {
        return values;
      }
      cursor = rows.at(-1)?.k ?? cursor;
    }
  }

  private hasTable(name: string): boolean {
    return (
      this.ctx.storage.sql.exec("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?", name).toArray()
        .length > 0
    );
  }

  private static toSigned(row: CommitmentRow): SignedCommitment {
    return { commitment: JSON.parse(row.body) as Commitment, signature: row.signature };
  }
}
