import type { Candidate, CandidateRepository } from '@ballot/app';

interface CandidateRow {
  id: string;
  election_id: string;
  office_id: string;
  member_id: string | null;
  name: string;
  photo_key: string | null;
  statement: string | null;
  position: number;
  created_at: string;
}

const toCandidate = (row: CandidateRow): Candidate => ({
  id: row.id,
  electionId: row.election_id,
  officeId: row.office_id,
  memberId: row.member_id,
  name: row.name,
  photoKey: row.photo_key,
  statement: row.statement,
  position: row.position,
  createdAt: row.created_at,
});

export class D1CandidateRepository implements CandidateRepository {
  constructor(private readonly db: D1Database) {}

  async findById(id: string): Promise<Candidate | null> {
    const row = await this.db.prepare('SELECT * FROM candidates WHERE id = ?').bind(id).first<CandidateRow>();

    return row ? toCandidate(row) : null;
  }

  async listForElection(electionId: string, limit: number): Promise<Candidate[]> {
    const { results } = await this.db
      .prepare('SELECT * FROM candidates WHERE election_id = ? ORDER BY office_id, position, id LIMIT ?')
      .bind(electionId, limit)
      .all<CandidateRow>();

    return results.map(toCandidate);
  }

  async countForElection(electionId: string): Promise<number> {
    return this.count('SELECT COUNT(*) AS total FROM candidates WHERE election_id = ?', electionId);
  }

  async countForOffice(officeId: string): Promise<number> {
    return this.count('SELECT COUNT(*) AS total FROM candidates WHERE office_id = ?', officeId);
  }

  async create(candidate: Candidate): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO candidates (id, election_id, office_id, member_id, name, photo_key, statement, position, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        candidate.id,
        candidate.electionId,
        candidate.officeId,
        candidate.memberId,
        candidate.name,
        candidate.photoKey,
        candidate.statement,
        candidate.position,
        candidate.createdAt,
      )
      .run();
  }

  async update(candidate: Candidate): Promise<void> {
    await this.db
      .prepare('UPDATE candidates SET name = ?, photo_key = ?, statement = ?, position = ? WHERE id = ?')
      .bind(candidate.name, candidate.photoKey, candidate.statement, candidate.position, candidate.id)
      .run();
  }

  async delete(id: string): Promise<void> {
    await this.db.prepare('DELETE FROM candidates WHERE id = ?').bind(id).run();
  }

  async findForMember(officeId: string, memberId: string): Promise<Candidate | null> {
    const row = await this.db
      .prepare('SELECT * FROM candidates WHERE office_id = ? AND member_id = ? ORDER BY created_at LIMIT 1')
      .bind(officeId, memberId)
      .first<CandidateRow>();

    return row ? toCandidate(row) : null;
  }

  async standsFor(officeId: string, memberId: string): Promise<boolean> {
    const row = await this.db
      .prepare('SELECT 1 AS found FROM candidates WHERE office_id = ? AND member_id = ? LIMIT 1')
      .bind(officeId, memberId)
      .first();

    return row !== null;
  }

  async isCandidateByEmail(electionId: string, email: string): Promise<boolean> {
    const row = await this.db
      .prepare(
        `SELECT 1 AS found FROM candidates c
           JOIN members m ON m.id = c.member_id
          WHERE c.election_id = ? AND m.email = ?
          LIMIT 1`,
      )
      .bind(electionId, email)
      .first();

    return row !== null;
  }

  private async count(sql: string, id: string): Promise<number> {
    const row = await this.db.prepare(sql).bind(id).first<{ total: number }>();

    return row?.total ?? 0;
  }
}
