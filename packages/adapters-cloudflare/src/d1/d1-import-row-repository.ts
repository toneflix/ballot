import type {
  EarlierRow,
  ImportJob,
  ImportResolution,
  ImportRow,
  ImportRowFilter,
  ImportRowRepository,
  ImportRowStatus,
  MatchKeys,
  MemberInput,
  MemberIssue,
  Page,
  PageRequest,
  RowCheck,
  StagedRow,
} from '@ballot/app';
import { parseJson } from './rows';

interface ImportRowRecord {
  job_id: string;
  position: number;
  row_number: number;
  cells: string;
  input: string;
  full_name: string | null;
  email: string | null;
  phone: string | null;
  external_ref: string | null;
  attributes: string | null;
  issues: string;
  status: ImportRowStatus;
  match_member_id: string | null;
  match_row_number: number | null;
  resolution: ImportResolution | null;
  new_member_id: string;
  entry_id: string;
  committed_member_id: string | null;
}

const toRow = (row: ImportRowRecord): ImportRow => ({
  jobId: row.job_id,
  position: row.position,
  rowNumber: row.row_number,
  cells: parseJson<string[]>(row.cells, []),
  input: parseJson<MemberInput>(row.input, {}),
  fullName: row.full_name,
  email: row.email,
  phone: row.phone,
  externalRef: row.external_ref,
  attributes: parseJson<Record<string, string>>(row.attributes, {}),
  issues: parseJson<MemberIssue[]>(row.issues, []),
  status: row.status,
  matchMemberId: row.match_member_id,
  matchRowNumber: row.match_row_number,
  resolution: row.resolution,
  newMemberId: row.new_member_id,
  entryId: row.entry_id,
  committedMemberId: row.committed_member_id,
});

const flagged = (row: Pick<ImportRow, 'status' | 'issues'>): 0 | 1 =>
  row.status === 'duplicate' || row.status === 'invalid' || row.issues.some((issue) => issue.severity !== 'notice')
    ? 1
    : 0;

const field = (name: string) => `json_extract(j.value, '$.${name}')`;

/** Largest JSON array bound to one statement, well under D1's 2 MB limit on a single value. */
const MAX_CHUNK_CHARS = 512 * 1024;

/** Serializes rows into JSON arrays of at most MAX_CHUNK_CHARS each, keeping file order. */
function chunked(rows: object[]): string[] {
  const chunks: string[] = [];
  let current: string[] = [];
  let size = 2;
  for (const row of rows) {
    const json = JSON.stringify(row);
    if (current.length > 0 && size + json.length + 1 > MAX_CHUNK_CHARS) {
      chunks.push(`[${current.join(',')}]`);
      current = [];
      size = 2;
    }
    current.push(json);
    size += json.length + 1;
  }
  if (current.length > 0) {
    chunks.push(`[${current.join(',')}]`);
  }

  return chunks;
}

/** Positions [?2, ?3) of job ?1, guarded so the statement runs only while the commit cursor is still at ?2. */
const COMMIT_RANGE = `job_id = ?1 AND position >= ?2 AND position < ?3
  AND EXISTS (SELECT 1 FROM import_jobs WHERE id = ?1 AND status = 'committing' AND committed_rows = ?2)`;

export class D1ImportRowRepository implements ImportRowRepository {
  constructor(private readonly db: D1Database) {}

  async earliestByKey(jobId: string, keys: MatchKeys, beforePosition: number): Promise<EarlierRow[]> {
    if (keys.emails.length + keys.phones.length + keys.externalRefs.length === 0) {
      return [];
    }

    const earliest = (kind: keyof MatchKeys, column: string, bind: string) =>
      `SELECT '${kind}' AS kind, ${column} AS value,
              MIN(CASE WHEN status = 'duplicate' THEN match_row_number ELSE row_number END) AS row_number
         FROM import_rows
        WHERE job_id = ?1 AND position < ?2 AND status <> 'invalid' AND ${column} IN (SELECT value FROM json_each(${bind}))
        GROUP BY ${column}`;
    const { results } = await this.db
      .prepare(
        `SELECT k.kind, k.value, k.row_number, g.match_member_id
           FROM (${[
             earliest('emails', 'email', '?3'),
             earliest('phones', 'phone', '?4'),
             earliest('externalRefs', 'external_ref', '?5'),
           ].join(' UNION ALL ')}) k
           JOIN import_rows g ON g.job_id = ?1 AND g.row_number = k.row_number`,
      )
      .bind(
        jobId,
        beforePosition,
        JSON.stringify(keys.emails),
        JSON.stringify(keys.phones),
        JSON.stringify(keys.externalRefs),
      )
      .all<{ kind: keyof MatchKeys; value: string; row_number: number; match_member_id: string | null }>();

    return results.map((row) => ({
      kind: row.kind,
      value: row.value,
      rowNumber: row.row_number,
      memberId: row.match_member_id,
    }));
  }

  async stageBatch(jobId: string, offset: number, next: number, rows: StagedRow[]): Promise<boolean> {
    const payload = rows.map((row) => ({
      position: row.position,
      row_number: row.rowNumber,
      cells: JSON.stringify(row.cells),
      input: JSON.stringify(row.input),
      full_name: row.fullName,
      email: row.email,
      phone: row.phone,
      external_ref: row.externalRef,
      attributes: JSON.stringify(row.attributes),
      issues: JSON.stringify(row.issues),
      status: row.status,
      flagged: flagged(row),
      match_member_id: row.matchMemberId,
      match_row_number: row.matchRowNumber,
      new_member_id: row.newMemberId,
      entry_id: row.entryId,
    }));
    const columns = Object.keys(payload[0] ?? {});
    const insert = chunked(payload).map((chunk) =>
      this.db
        .prepare(
          `INSERT INTO import_rows (job_id, ${columns.join(', ')})
           SELECT ?1, ${columns.map(field).join(', ')}
             FROM json_each(?2) j
            WHERE EXISTS (SELECT 1 FROM import_jobs WHERE id = ?1 AND status = 'staging' AND staged_rows = ?3)`,
        )
        .bind(jobId, chunk, offset),
    );

    const results = await this.db.batch([
      ...insert,
      this.db
        .prepare(
          `UPDATE import_jobs SET staged_rows = ?3, updated_at = ?4
            WHERE id = ?1 AND status = 'staging' AND staged_rows = ?2`,
        )
        .bind(jobId, offset, next, new Date().toISOString()),
    ]);

    return results.at(-1)?.meta.changes === 1;
  }

  async range(jobId: string, offset: number, limit: number): Promise<ImportRow[]> {
    const { results } = await this.db
      .prepare('SELECT * FROM import_rows WHERE job_id = ? AND position >= ? ORDER BY position LIMIT ?')
      .bind(jobId, offset, limit)
      .all<ImportRowRecord>();

    return results.map(toRow);
  }

  async recheckBatch(jobId: string, offset: number, next: number, checks: RowCheck[]): Promise<boolean> {
    const payload = checks.map((check) => ({
      position: check.position,
      status: check.status,
      issues: JSON.stringify(check.issues),
      flagged: flagged(check),
      match_member_id: check.matchMemberId,
      match_row_number: check.matchRowNumber,
      resolution: check.resolution,
    }));

    const results = await this.db.batch([
      this.db
        .prepare(
          `UPDATE import_rows
              SET status = ${field('status')}, issues = ${field('issues')}, flagged = ${field('flagged')},
                  match_member_id = ${field('match_member_id')}, match_row_number = ${field('match_row_number')},
                  resolution = ${field('resolution')}
             FROM json_each(?2) j
            WHERE import_rows.job_id = ?1 AND import_rows.position = ${field('position')}
              AND EXISTS (SELECT 1 FROM import_jobs WHERE id = ?1 AND status = 'staging' AND staged_rows = ?3)`,
        )
        .bind(jobId, JSON.stringify(payload), offset),
      this.db
        .prepare(
          `UPDATE import_jobs SET staged_rows = ?3, updated_at = ?4
            WHERE id = ?1 AND status = 'staging' AND staged_rows = ?2`,
        )
        .bind(jobId, offset, next, new Date().toISOString()),
    ]);

    return results.at(-1)?.meta.changes === 1;
  }

  async externalRefCounts(jobId: string, externalRefs: string[]): Promise<Map<string, number>> {
    if (externalRefs.length === 0) {
      return new Map();
    }

    const { results } = await this.db
      .prepare(
        `SELECT external_ref, COUNT(*) AS total FROM import_rows
          WHERE job_id = ?1 AND status <> 'invalid' AND external_ref IN (SELECT value FROM json_each(?2))
          GROUP BY external_ref`,
      )
      .bind(jobId, JSON.stringify(externalRefs))
      .all<{ external_ref: string; total: number }>();

    return new Map(results.map((row) => [row.external_ref, row.total]));
  }

  async commitBatch(job: ImportJob, offset: number, next: number, now: string): Promise<boolean> {
    const mergeDuplicates = this.db
      .prepare(
        `UPDATE import_rows
            SET committed_member_id = (SELECT o.committed_member_id FROM import_rows o
                                        WHERE o.job_id = import_rows.job_id AND o.row_number = import_rows.match_row_number)
          WHERE ${COMMIT_RANGE} AND status = 'duplicate' AND COALESCE(resolution, 'merge') = 'merge'
            AND committed_member_id IS NULL`,
      )
      .bind(job.id, offset, next);

    const statements = [
      this.db
        .prepare(
          `UPDATE import_rows SET committed_member_id = new_member_id
            WHERE ${COMMIT_RANGE} AND (status = 'new' OR (status = 'duplicate' AND resolution = 'keep_both'))`,
        )
        .bind(job.id, offset, next),
      this.db
        .prepare(
          `UPDATE import_rows SET committed_member_id = match_member_id WHERE ${COMMIT_RANGE} AND status = 'update'`,
        )
        .bind(job.id, offset, next),
      this.db
        .prepare(
          `INSERT INTO members (id, workspace_id, full_name, email, phone, external_ref, attributes, sample, created_at)
           SELECT new_member_id, ?4, full_name, email, phone, external_ref, attributes, 0, ?5
             FROM import_rows
            WHERE ${COMMIT_RANGE} AND committed_member_id = new_member_id
           ON CONFLICT DO NOTHING`,
        )
        .bind(job.id, offset, next, job.workspaceId, now),
      this.db
        .prepare(
          `UPDATE import_rows
              SET committed_member_id = (SELECT m.id FROM members m
                                          WHERE m.workspace_id = ?4 AND m.external_ref = import_rows.external_ref)
            WHERE ${COMMIT_RANGE} AND committed_member_id = new_member_id
              AND NOT EXISTS (SELECT 1 FROM members WHERE id = import_rows.new_member_id)`,
        )
        .bind(job.id, offset, next, job.workspaceId),
      this.db
        .prepare(
          `UPDATE OR IGNORE members
              SET full_name = r.full_name,
                  email = COALESCE(r.email, members.email),
                  phone = COALESCE(r.phone, members.phone),
                  external_ref = COALESCE(r.external_ref, members.external_ref),
                  attributes = json_patch(COALESCE(members.attributes, '{}'), COALESCE(r.attributes, '{}')),
                  updated_at = ?4
             FROM import_rows r
            WHERE r.job_id = ?1 AND r.position >= ?2 AND r.position < ?3 AND r.status = 'update'
              AND members.id = r.match_member_id
              AND EXISTS (SELECT 1 FROM import_jobs WHERE id = ?1 AND status = 'committing' AND committed_rows = ?2)`,
        )
        .bind(job.id, offset, next, now),
      mergeDuplicates,
      this.db
        .prepare(
          `UPDATE members
              SET email = COALESCE(members.email, r.email),
                  phone = COALESCE(members.phone, r.phone),
                  attributes = json_patch(COALESCE(r.attributes, '{}'), COALESCE(members.attributes, '{}')),
                  updated_at = ?4
             FROM import_rows r
            WHERE r.job_id = ?1 AND r.position >= ?2 AND r.position < ?3 AND r.status = 'duplicate'
              AND COALESCE(r.resolution, 'merge') = 'merge' AND members.id = r.committed_member_id
              AND EXISTS (SELECT 1 FROM import_jobs WHERE id = ?1 AND status = 'committing' AND committed_rows = ?2)`,
        )
        .bind(job.id, offset, next, now),
      ...(job.electionId
        ? [
            this.db
              .prepare(
                `INSERT INTO voter_list_entries (id, election_id, member_id, status, created_at)
                 SELECT entry_id, ?4, committed_member_id, 'listed', ?5
                   FROM import_rows
                  WHERE ${COMMIT_RANGE} AND committed_member_id IS NOT NULL
                 ON CONFLICT (election_id, member_id) DO UPDATE SET status = 'listed'`,
              )
              .bind(job.id, offset, next, job.electionId, now),
          ]
        : []),
      this.db
        .prepare(
          `UPDATE import_jobs SET committed_rows = ?3, updated_at = ?4
            WHERE id = ?1 AND status = 'committing' AND committed_rows = ?2`,
        )
        .bind(job.id, offset, next, now),
    ];

    const results = await this.db.batch(statements);

    return results.at(-1)?.meta.changes === 1;
  }

  async refreshCounts(jobId: string): Promise<void> {
    const count = (condition: string) => `(SELECT COUNT(*) FROM import_rows WHERE job_id = ?1 AND ${condition})`;

    await this.db
      .prepare(
        `UPDATE import_jobs
            SET new_rows = ${count("status = 'new'")},
                update_rows = ${count("status = 'update'")},
                duplicate_rows = ${count("status = 'duplicate'")},
                invalid_rows = ${count("status = 'invalid'")},
                flagged_rows = ${count('flagged = 1')}
          WHERE id = ?1`,
      )
      .bind(jobId)
      .run();
  }

  async find(jobId: string, rowNumber: number): Promise<ImportRow | null> {
    const row = await this.db
      .prepare('SELECT * FROM import_rows WHERE job_id = ? AND row_number = ?')
      .bind(jobId, rowNumber)
      .first<ImportRowRecord>();

    return row ? toRow(row) : null;
  }

  async list(jobId: string, filter: ImportRowFilter, page: PageRequest): Promise<Page<ImportRow>> {
    const condition = filter === 'all' ? '' : filter === 'needs_review' ? 'AND flagged = 1' : 'AND status = ?4';
    const after = page.cursor === undefined ? Number.NaN : Number(page.cursor);
    const binds: Array<string | number | null> = [jobId, Number.isFinite(after) ? after : null, page.limit + 1];
    const { results } = await this.db
      .prepare(
        `SELECT * FROM import_rows
          WHERE job_id = ?1 ${condition} AND (?2 IS NULL OR row_number > ?2)
          ORDER BY row_number
          LIMIT ?3`,
      )
      .bind(...binds, ...(condition.includes('?4') ? [filter] : []))
      .all<ImportRowRecord>();

    const items = results.slice(0, page.limit).map(toRow);

    return {
      items,
      nextCursor: results.length > page.limit ? String(items.at(-1)?.rowNumber ?? '') : null,
    };
  }

  async update(row: ImportRow): Promise<void> {
    await this.db
      .prepare(
        `UPDATE import_rows
            SET input = ?, full_name = ?, email = ?, phone = ?, external_ref = ?, attributes = ?, issues = ?,
                status = ?, flagged = ?, match_member_id = ?, match_row_number = ?, resolution = ?
          WHERE job_id = ? AND position = ?`,
      )
      .bind(
        JSON.stringify(row.input),
        row.fullName,
        row.email,
        row.phone,
        row.externalRef,
        JSON.stringify(row.attributes),
        JSON.stringify(row.issues),
        row.status,
        flagged(row),
        row.matchMemberId,
        row.matchRowNumber,
        row.resolution,
        row.jobId,
        row.position,
      )
      .run();
  }
}
