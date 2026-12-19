import type {
  Nomination,
  NominationCounts,
  NominationRepository,
  NominationStatus,
  NominationView,
  Page,
  PageRequest,
} from '@ballot/app';
import { Pagination } from '@ballot/app';
import { pageBinds } from '../rows';

interface NominationRow {
  id: string;
  election_id: string;
  office_id: string;
  nominee_member_id: string;
  nominator_entry_id: string | null;
  nominator_name: string;
  reason: string;
  statement: string | null;
  photo_key: string | null;
  nominee_token_hash: string;
  status: NominationStatus;
  seconds: number;
  accepted_at: string | null;
  decision_note: string | null;
  decided_by: string | null;
  decided_at: string | null;
  candidate_id: string | null;
  created_at: string;
  office_title: string;
  nominee_name: string;
}

const SELECT_VIEW = `SELECT n.*, o.title AS office_title, m.full_name AS nominee_name
  FROM nominations n
  JOIN offices o ON o.id = n.office_id
  JOIN members m ON m.id = n.nominee_member_id`;

const toView = (row: NominationRow): NominationView => ({
  id: row.id,
  electionId: row.election_id,
  officeId: row.office_id,
  nomineeMemberId: row.nominee_member_id,
  nominatorEntryId: row.nominator_entry_id,
  nominatorName: row.nominator_name,
  reason: row.reason,
  statement: row.statement,
  photoKey: row.photo_key,
  nomineeTokenHash: row.nominee_token_hash,
  status: row.status,
  seconds: row.seconds,
  acceptedAt: row.accepted_at,
  decisionNote: row.decision_note,
  decidedBy: row.decided_by,
  decidedAt: row.decided_at,
  candidateId: row.candidate_id,
  createdAt: row.created_at,
  officeTitle: row.office_title,
  nomineeName: row.nominee_name,
});

export class D1NominationRepository implements NominationRepository {
  constructor(private readonly db: D1Database) {}

  async create(nomination: Nomination): Promise<boolean> {
    const result = await this.db
      .prepare(
        `INSERT INTO nominations
           (id, election_id, office_id, nominee_member_id, nominator_entry_id, nominator_name, reason, statement, photo_key,
            nominee_token_hash, status, seconds, accepted_at, decision_note, decided_by, decided_at, candidate_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT DO NOTHING`,
      )
      .bind(
        nomination.id,
        nomination.electionId,
        nomination.officeId,
        nomination.nomineeMemberId,
        nomination.nominatorEntryId,
        nomination.nominatorName,
        nomination.reason,
        nomination.statement,
        nomination.photoKey,
        nomination.nomineeTokenHash,
        nomination.status,
        nomination.seconds,
        nomination.acceptedAt,
        nomination.decisionNote,
        nomination.decidedBy,
        nomination.decidedAt,
        nomination.candidateId,
        nomination.createdAt,
      )
      .run();

    return result.meta.changes === 1;
  }

  async findById(id: string): Promise<NominationView | null> {
    const row = await this.db.prepare(`${SELECT_VIEW} WHERE n.id = ?`).bind(id).first<NominationRow>();

    return row ? toView(row) : null;
  }

  async findByNomineeTokenHash(tokenHash: string): Promise<NominationView | null> {
    const row = await this.db
      .prepare(`${SELECT_VIEW} WHERE n.nominee_token_hash = ?`)
      .bind(tokenHash)
      .first<NominationRow>();

    return row ? toView(row) : null;
  }

  async countByNominator(officeId: string, nominatorEntryId: string): Promise<number> {
    const row = await this.db
      .prepare(
        `SELECT COUNT(*) AS total FROM nominations WHERE office_id = ? AND nominator_entry_id = ? AND status != 'withdrawn'`,
      )
      .bind(officeId, nominatorEntryId)
      .first<{ total: number }>();

    return row?.total ?? 0;
  }

  async list(electionId: string, officeId: string | undefined, page: PageRequest): Promise<Page<NominationView>> {
    const [cursor, limit] = pageBinds(page);
    const { results } = await this.db
      .prepare(
        `${SELECT_VIEW}
          WHERE n.election_id = ?1 AND (?2 IS NULL OR n.office_id = ?2) AND (?3 IS NULL OR n.id > ?3)
          ORDER BY n.id
          LIMIT ?4`,
      )
      .bind(electionId, officeId ?? null, cursor, limit)
      .all<NominationRow>();

    return Pagination.fromRows(results.map(toView), page);
  }

  async counts(electionId: string, secondersRequired: number): Promise<NominationCounts> {
    const row = await this.db
      .prepare(
        `SELECT COUNT(*) AS total,
                COALESCE(SUM(CASE WHEN status = 'open' AND (seconds < ?2 OR accepted_at IS NULL) THEN 1 ELSE 0 END), 0) AS waiting,
                COALESCE(SUM(CASE WHEN status = 'open' AND seconds >= ?2 AND accepted_at IS NOT NULL THEN 1 ELSE 0 END), 0) AS ready,
                COALESCE(SUM(CASE WHEN status = 'approved' THEN 1 ELSE 0 END), 0) AS approved
           FROM nominations WHERE election_id = ?1`,
      )
      .bind(electionId, secondersRequired)
      .first<NominationCounts>();

    return row ?? { total: 0, waiting: 0, ready: 0, approved: 0 };
  }

  async hasSeconded(nominationId: string, entryId: string): Promise<boolean> {
    const row = await this.db
      .prepare('SELECT 1 AS found FROM nomination_seconds WHERE nomination_id = ? AND entry_id = ?')
      .bind(nominationId, entryId)
      .first();

    return row !== null;
  }

  async addSecond(nominationId: string, entryId: string, at: string): Promise<boolean> {
    const [inserted] = await this.db.batch([
      this.db
        .prepare(
          'INSERT INTO nomination_seconds (nomination_id, entry_id, seconded_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING',
        )
        .bind(nominationId, entryId, at),
      this.db
        .prepare(
          `UPDATE nominations SET seconds = (SELECT COUNT(*) FROM nomination_seconds WHERE nomination_id = ?1) WHERE id = ?1`,
        )
        .bind(nominationId),
    ]);

    return inserted?.meta.changes === 1;
  }

  async respond(
    id: string,
    answer: { acceptedAt: string | null; statement: string | null; withdraw: boolean },
  ): Promise<void> {
    await this.db
      .prepare(
        `UPDATE nominations
            SET accepted_at = ?, statement = ?, status = CASE WHEN ? THEN 'withdrawn' ELSE status END
          WHERE id = ? AND status = 'open'`,
      )
      .bind(answer.acceptedAt, answer.statement, answer.withdraw ? 1 : 0, id)
      .run();
  }

  async setPhoto(id: string, photoKey: string): Promise<void> {
    await this.db.prepare('UPDATE nominations SET photo_key = ? WHERE id = ?').bind(photoKey, id).run();
  }

  async decide(
    id: string,
    decision: { status: 'approved' | 'rejected'; note: string | null; by: string; at: string },
  ): Promise<boolean> {
    const result = await this.db
      .prepare(
        `UPDATE nominations SET status = ?, decision_note = ?, decided_by = ?, decided_at = ? WHERE id = ? AND status = 'open'`,
      )
      .bind(decision.status, decision.note, decision.by, decision.at, id)
      .run();

    return result.meta.changes === 1;
  }

  async approvedWithoutCandidate(electionId: string, afterId: string, limit: number): Promise<NominationView[]> {
    const { results } = await this.db
      .prepare(
        `${SELECT_VIEW} WHERE n.election_id = ? AND n.status = 'approved' AND n.candidate_id IS NULL AND n.id > ? ORDER BY n.id LIMIT ?`,
      )
      .bind(electionId, afterId, limit)
      .all<NominationRow>();

    return results.map(toView);
  }

  async linkCandidate(id: string, candidateId: string): Promise<void> {
    await this.db.prepare('UPDATE nominations SET candidate_id = ? WHERE id = ?').bind(candidateId, id).run();
  }
}
