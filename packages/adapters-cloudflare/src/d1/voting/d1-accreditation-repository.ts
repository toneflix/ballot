import type { Accreditation, AccreditationMethod, AccreditationRepository } from '@ballot/app';

interface AccreditationRow {
  id: string;
  election_id: string;
  entry_id: string;
  method: AccreditationMethod;
  verified_at: string;
  reviewed_by: string | null;
}

export class D1AccreditationRepository implements AccreditationRepository {
  constructor(private readonly db: D1Database) {}

  async record(accreditation: Accreditation): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO accreditations (id, election_id, entry_id, method, verified_at, reviewed_by)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT (entry_id) DO NOTHING`,
      )
      .bind(
        accreditation.id,
        accreditation.electionId,
        accreditation.entryId,
        accreditation.method,
        accreditation.verifiedAt,
        accreditation.reviewedBy,
      )
      .run();
  }

  async findByEntry(entryId: string): Promise<Accreditation | null> {
    const row = await this.db
      .prepare('SELECT * FROM accreditations WHERE entry_id = ?')
      .bind(entryId)
      .first<AccreditationRow>();

    return row
      ? {
          id: row.id,
          electionId: row.election_id,
          entryId: row.entry_id,
          method: row.method,
          verifiedAt: row.verified_at,
          reviewedBy: row.reviewed_by,
        }
      : null;
  }

  async countForElection(electionId: string): Promise<number> {
    const row = await this.db
      .prepare('SELECT COUNT(*) AS total FROM accreditations WHERE election_id = ?')
      .bind(electionId)
      .first<{ total: number }>();

    return row?.total ?? 0;
  }
}
