import type { Office, OfficeRepository } from '@ballot/app';
import { toBool } from './rows';

interface OfficeRow {
  id: string;
  election_id: string;
  title: string;
  seats: number;
  allow_abstain: number;
  position: number;
  created_at: string;
}

const toOffice = (row: OfficeRow): Office => ({
  id: row.id,
  electionId: row.election_id,
  title: row.title,
  seats: row.seats,
  allowAbstain: toBool(row.allow_abstain),
  position: row.position,
  createdAt: row.created_at,
});

export class D1OfficeRepository implements OfficeRepository {
  constructor(private readonly db: D1Database) {}

  async findById(id: string): Promise<Office | null> {
    const row = await this.db.prepare('SELECT * FROM offices WHERE id = ?').bind(id).first<OfficeRow>();

    return row ? toOffice(row) : null;
  }

  async listForElection(electionId: string, limit: number): Promise<Office[]> {
    const { results } = await this.db
      .prepare('SELECT * FROM offices WHERE election_id = ? ORDER BY position, id LIMIT ?')
      .bind(electionId, limit)
      .all<OfficeRow>();

    return results.map(toOffice);
  }

  async countForElection(electionId: string): Promise<number> {
    const row = await this.db
      .prepare('SELECT COUNT(*) AS total FROM offices WHERE election_id = ?')
      .bind(electionId)
      .first<{ total: number }>();

    return row?.total ?? 0;
  }

  async titlesWithoutCandidates(electionId: string, limit: number): Promise<string[]> {
    const { results } = await this.db
      .prepare(
        `SELECT o.title FROM offices o
          WHERE o.election_id = ?1 AND NOT EXISTS (SELECT 1 FROM candidates c WHERE c.office_id = o.id)
          ORDER BY o.position, o.id
          LIMIT ?2`,
      )
      .bind(electionId, limit)
      .all<{ title: string }>();

    return results.map((row) => row.title);
  }

  async create(office: Office): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO offices (id, election_id, title, seats, allow_abstain, position, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        office.id,
        office.electionId,
        office.title,
        office.seats,
        office.allowAbstain ? 1 : 0,
        office.position,
        office.createdAt,
      )
      .run();
  }

  async update(office: Office): Promise<void> {
    await this.db
      .prepare('UPDATE offices SET title = ?, seats = ?, allow_abstain = ?, position = ? WHERE id = ?')
      .bind(office.title, office.seats, office.allowAbstain ? 1 : 0, office.position, office.id)
      .run();
  }

  async delete(id: string): Promise<void> {
    await this.db.batch([
      this.db.prepare('DELETE FROM candidates WHERE office_id = ?').bind(id),
      this.db.prepare('DELETE FROM offices WHERE id = ?').bind(id),
    ]);
  }
}
