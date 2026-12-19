import type { PassPurpose, VoterPass, VoterPassRepository } from '@ballot/app';

interface PassRow {
  id: string;
  election_id: string;
  entry_id: string;
  purpose: PassPurpose;
  token_hash: string;
  expires_at: string;
  created_at: string;
}

export class D1VoterPassRepository implements VoterPassRepository {
  constructor(private readonly db: D1Database) {}

  async create(pass: VoterPass): Promise<void> {
    await this.db
      .prepare(
        'INSERT INTO voter_passes (id, election_id, entry_id, purpose, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      )
      .bind(pass.id, pass.electionId, pass.entryId, pass.purpose, pass.tokenHash, pass.expiresAt, pass.createdAt)
      .run();
  }

  async findByTokenHash(tokenHash: string): Promise<VoterPass | null> {
    const row = await this.db
      .prepare('SELECT * FROM voter_passes WHERE token_hash = ?')
      .bind(tokenHash)
      .first<PassRow>();

    return row
      ? {
          id: row.id,
          electionId: row.election_id,
          entryId: row.entry_id,
          purpose: row.purpose,
          tokenHash: row.token_hash,
          expiresAt: row.expires_at,
          createdAt: row.created_at,
        }
      : null;
  }

  async delete(id: string): Promise<void> {
    await this.db.prepare('DELETE FROM voter_passes WHERE id = ?').bind(id).run();
  }

  async deleteExpired(before: string, limit: number): Promise<number> {
    const result = await this.db
      .prepare('DELETE FROM voter_passes WHERE id IN (SELECT id FROM voter_passes WHERE expires_at < ? LIMIT ?)')
      .bind(before, limit)
      .run();

    return result.meta.changes;
  }
}
