import type { Session, SessionRepository } from '@ballot/app';

interface SessionRow {
  id: string;
  user_id: string;
  token_hash: string;
  expires_at: string;
  created_at: string;
}

export class D1SessionRepository implements SessionRepository {
  constructor(private readonly db: D1Database) {}

  async create(session: Session): Promise<void> {
    await this.db
      .prepare('INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)')
      .bind(session.id, session.userId, session.tokenHash, session.expiresAt, session.createdAt)
      .run();
  }

  async findByTokenHash(tokenHash: string): Promise<Session | null> {
    const row = await this.db
      .prepare('SELECT * FROM sessions WHERE token_hash = ?')
      .bind(tokenHash)
      .first<SessionRow>();

    return row
      ? {
          id: row.id,
          userId: row.user_id,
          tokenHash: row.token_hash,
          expiresAt: row.expires_at,
          createdAt: row.created_at,
        }
      : null;
  }

  async delete(id: string): Promise<void> {
    await this.db.prepare('DELETE FROM sessions WHERE id = ?').bind(id).run();
  }

  async deleteExpired(before: string, limit: number): Promise<number> {
    const result = await this.db
      .prepare('DELETE FROM sessions WHERE id IN (SELECT id FROM sessions WHERE expires_at < ? LIMIT ?)')
      .bind(before, limit)
      .run();

    return result.meta.changes;
  }
}
