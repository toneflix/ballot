import type { Schemas } from '@ballot/api-client';
import { api, expectPublic } from './api';

type Core = typeof import('@ballot/domain-wasm');

export type CheckName = 'signatures' | 'leaves' | 'ballotRoot' | 'recount' | 'receipts';

export type CheckState = 'waiting' | 'running' | 'passed' | 'failed';

export const CHECKS: Array<{ name: CheckName; label: string }> = [
  { name: 'signatures', label: 'Every commitment is signed with the election key' },
  { name: 'leaves', label: 'Every ballot hashes to its published leaf' },
  { name: 'ballotRoot', label: 'The ballots rebuild the final Merkle root' },
  { name: 'recount', label: 'A recount matches the signed totals' },
  { name: 'receipts', label: 'The receipt set rebuilds its root and matches the ballot count' },
];

const PAGE = 100;

/**
 * Rechecks a closed election in the browser with the same Rust code the server uses: it downloads
 * every commitment, ballot and receipt hash through the public API, then recomputes hashes, roots,
 * the recount and the signatures.
 */
export class ResultVerifier {
  private core: Core | null = null;

  constructor(
    private readonly electionId: string,
    private readonly publicKey: string,
    private readonly report: (name: CheckName, state: CheckState) => void,
  ) {}

  async run(): Promise<boolean> {
    const core = await this.loadCore();
    const commitments = await this.all('/public/elections/{election}/commitments');
    const final = commitments.at(-1)?.commitment;

    const signed = this.check('signatures', () =>
      commitments.every(
        (item, index) =>
          item.commitment.election_id === this.electionId &&
          item.commitment.sequence === index + 1 &&
          item.commitment.ballot_count >= (commitments[index - 1]?.commitment.ballot_count ?? 0) &&
          core.verifyCommitment(JSON.stringify(item.commitment), this.publicKey, item.signature),
      ),
    );
    if (!final?.is_final || !signed) {
      for (const name of ['leaves', 'ballotRoot', 'recount', 'receipts'] as const) {
        this.report(name, 'failed');
      }

      return false;
    }

    this.report('leaves', 'running');
    this.report('ballotRoot', 'running');
    this.report('recount', 'running');
    const ballots = await this.all('/public/elections/{election}/ballots');
    const leavesMatch = this.check('leaves', () =>
      ballots.every(
        (ballot) =>
          core.ballotLeafHash(JSON.stringify({ id: ballot.id, choices: ballot.choices })) === ballot.leaf_hash,
      ),
    );
    const rootMatches = this.check(
      'ballotRoot',
      () =>
        ballots.length === final.ballot_count &&
        core.merkleRoot(JSON.stringify(ballots.map((ballot) => ballot.leaf_hash))) === final.ballot_root,
    );
    const recountMatches = this.check('recount', () => {
      const recount = JSON.parse(core.recount(JSON.stringify(ballots))) as Schemas['TallyRow'][];
      const signedTotals = final.tallies.filter((row) => row.count > 0);
      const key = (row: Schemas['TallyRow']) => `${row.office_id}|${row.candidate_id ?? ''}|${row.count}`;

      return JSON.stringify(recount.map(key).sort()) === JSON.stringify(signedTotals.map(key).sort());
    });

    this.report('receipts', 'running');
    const receipts = await this.all('/public/elections/{election}/receipts');
    const receiptsMatch = this.check(
      'receipts',
      () => receipts.length === final.ballot_count && core.merkleRoot(JSON.stringify(receipts)) === final.receipt_root,
    );

    return leavesMatch && rootMatches && recountMatches && receiptsMatch;
  }

  private check(name: CheckName, test: () => boolean): boolean {
    let passed = false;
    try {
      passed = test();
    } catch {
      passed = false;
    }
    this.report(name, passed ? 'passed' : 'failed');

    return passed;
  }

  private async loadCore(): Promise<Core> {
    this.report('signatures', 'running');
    if (!this.core) {
      const [core, wasm] = await Promise.all([
        import('@ballot/domain-wasm'),
        import('@ballot/domain-wasm/domain.wasm?url'),
      ]);
      await core.default({ module_or_path: wasm.default });
      this.core = core;
    }

    return this.core;
  }

  private async all(path: '/public/elections/{election}/commitments'): Promise<Schemas['SignedCommitment'][]>;
  private async all(path: '/public/elections/{election}/ballots'): Promise<Schemas['PublishedBallot'][]>;
  private async all(path: '/public/elections/{election}/receipts'): Promise<string[]>;
  private async all(
    path:
      | '/public/elections/{election}/commitments'
      | '/public/elections/{election}/ballots'
      | '/public/elections/{election}/receipts',
  ): Promise<unknown[]> {
    const items: unknown[] = [];
    let cursor: string | undefined;

    do {
      const page: { items: unknown[]; next_cursor: string | null } = await api
        .GET(path, { params: { path: { election: this.electionId }, query: { limit: PAGE, cursor } } })
        .then(expectPublic);
      items.push(...page.items);
      cursor = page.next_cursor ?? undefined;
    } while (cursor);

    return items;
  }
}
