import {
  type ElectionResultsRepository,
  type Page,
  type PageRequest,
  Pagination,
  type ResultSignature,
  type ResultsState,
  type ResultsVisibility,
  type VoterListCounter,
} from '@ballot/app';
import { pageBinds } from './rows';

interface StateRow {
  results_visibility: ResultsVisibility;
  closed_at: string | null;
  published_at: string | null;
  final_sequence: number | null;
}

interface SignatureRow {
  user_id: string;
  user_name: string;
  sequence: number;
  ballot_root: string;
  signed_at: string;
}

export class D1ElectionResultsRepository implements ElectionResultsRepository {
  constructor(private readonly db: D1Database) {}

  async state(electionId: string): Promise<ResultsState | null> {
    const row = await this.db
      .prepare('SELECT results_visibility, closed_at, published_at, final_sequence FROM elections WHERE id = ?')
      .bind(electionId)
      .first<StateRow>();

    return row
      ? {
          resultsVisibility: row.results_visibility,
          closedAt: row.closed_at,
          publishedAt: row.published_at,
          finalSequence: row.final_sequence,
        }
      : null;
  }

  async close(electionId: string, closedAt: string): Promise<boolean> {
    const result = await this.db
      .prepare("UPDATE elections SET status = 'closed', closed_at = ?2 WHERE id = ?1 AND status = 'open'")
      .bind(electionId, closedAt)
      .run();

    return result.meta.changes === 1;
  }

  async recordFinal(electionId: string, sequence: number): Promise<void> {
    await this.db
      .prepare('UPDATE elections SET final_sequence = ?2 WHERE id = ?1 AND final_sequence IS NULL')
      .bind(electionId, sequence)
      .run();
  }

  async recordCloseFailure(electionId: string, failedAt: string): Promise<void> {
    await this.db.prepare('UPDATE elections SET close_failed_at = ?2 WHERE id = ?1').bind(electionId, failedAt).run();
  }

  async publish(electionId: string, publishedAt: string): Promise<boolean> {
    const result = await this.db
      .prepare(
        `UPDATE elections SET status = 'published', published_at = ?2
          WHERE id = ?1 AND status = 'closed' AND final_sequence IS NOT NULL`,
      )
      .bind(electionId, publishedAt)
      .run();

    return result.meta.changes === 1;
  }

  async dueForClosing(now: string, retryBefore: string, limit: number): Promise<string[]> {
    const { results } = await this.db
      .prepare(
        `SELECT id FROM elections
          WHERE (status = 'open' AND closes_at IS NOT NULL AND closes_at <= ?1)
             OR (status = 'closed' AND final_sequence IS NULL
                 AND (close_failed_at IS NULL OR close_failed_at < ?2))
          ORDER BY id
          LIMIT ?3`,
      )
      .bind(now, retryBefore, limit)
      .all<{ id: string }>();

    return results.map((row) => row.id);
  }

  async openElections(
    cursor: string | null,
    limit: number,
  ): Promise<Array<{ id: string; visibility: ResultsVisibility }>> {
    const { results } = await this.db
      .prepare(
        `SELECT id, results_visibility FROM elections
          WHERE status = 'open' AND (?1 IS NULL OR id > ?1)
          ORDER BY id
          LIMIT ?2`,
      )
      .bind(cursor, limit)
      .all<{ id: string; results_visibility: ResultsVisibility }>();

    return results.map((row) => ({ id: row.id, visibility: row.results_visibility }));
  }

  async setVisibility(electionId: string, visibility: ResultsVisibility): Promise<boolean> {
    const result = await this.db
      .prepare(
        `UPDATE elections SET results_visibility = ?2
          WHERE id = ?1 AND status NOT IN ('open', 'closed', 'published')`,
      )
      .bind(electionId, visibility)
      .run();

    return result.meta.changes === 1;
  }

  async addSignature(electionId: string, signature: ResultSignature): Promise<boolean> {
    const result = await this.db
      .prepare(
        `INSERT INTO result_signatures (election_id, user_id, sequence, ballot_root, signed_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (election_id, user_id) DO NOTHING`,
      )
      .bind(electionId, signature.userId, signature.sequence, signature.ballotRoot, signature.signedAt)
      .run();

    return result.meta.changes === 1;
  }

  async signatures(electionId: string, page: PageRequest): Promise<Page<ResultSignature>> {
    const [cursor, limit] = pageBinds(page);
    const { results } = await this.db
      .prepare(
        `SELECT s.user_id, u.name AS user_name, s.sequence, s.ballot_root, s.signed_at
           FROM result_signatures s JOIN users u ON u.id = s.user_id
          WHERE s.election_id = ?1 AND (?2 IS NULL OR s.user_id > ?2)
          ORDER BY s.user_id
          LIMIT ?3`,
      )
      .bind(electionId, cursor, limit)
      .all<SignatureRow>();

    const signatures = results.map((row) => ({
      userId: row.user_id,
      userName: row.user_name,
      sequence: row.sequence,
      ballotRoot: row.ballot_root,
      signedAt: row.signed_at,
    }));

    return Pagination.fromRows(signatures, page, (signature) => signature.userId);
  }

  async countSignatures(electionId: string): Promise<number> {
    const row = await this.db
      .prepare('SELECT COUNT(*) AS n FROM result_signatures WHERE election_id = ?')
      .bind(electionId)
      .first<{ n: number }>();

    return row?.n ?? 0;
  }
}

/** Counts listed voters on the admin track's voter list. */
export class D1VoterListCounter implements VoterListCounter {
  constructor(private readonly db: D1Database) {}

  async countEligible(electionId: string): Promise<number | null> {
    try {
      const row = await this.db
        .prepare("SELECT COUNT(*) AS n FROM voter_list_entries WHERE election_id = ? AND status = 'listed'")
        .bind(electionId)
        .first<{ n: number }>();

      return row?.n ?? 0;
    } catch (error) {
      if (String(error).includes('no such table')) {
        return null;
      }
      throw error;
    }
  }
}
