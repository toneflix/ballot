import type { SignInLink, SignInLinkRepository } from '@ballot/app';

interface SignInLinkRow {
  id: string;
  user_id: string;
  token_hash: string;
  expires_at: string;
  used_at: string | null;
  created_at: string;
}

export class D1SignInLinkRepository implements SignInLinkRepository {
  constructor(private readonly db: D1Database) {}

  async create(link: SignInLink): Promise<void> {
    await this.db
      .prepare(
        'INSERT INTO sign_in_links (id, user_id, token_hash, expires_at, used_at, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      )
      .bind(link.id, link.userId, link.tokenHash, link.expiresAt, link.usedAt, link.createdAt)
      .run();
  }

  async findByTokenHash(tokenHash: string): Promise<SignInLink | null> {
    const row = await this.db
      .prepare('SELECT * FROM sign_in_links WHERE token_hash = ?')
      .bind(tokenHash)
      .first<SignInLinkRow>();

    return row
      ? {
          id: row.id,
          userId: row.user_id,
          tokenHash: row.token_hash,
          expiresAt: row.expires_at,
          usedAt: row.used_at,
          createdAt: row.created_at,
        }
      : null;
  }

  async claim(id: string, usedAt: string): Promise<boolean> {
    const result = await this.db
      .prepare('UPDATE sign_in_links SET used_at = ? WHERE id = ? AND used_at IS NULL')
      .bind(usedAt, id)
      .run();

    return result.meta.changes === 1;
  }

  async deleteExpired(before: string, limit: number): Promise<number> {
    const result = await this.db
      .prepare('DELETE FROM sign_in_links WHERE id IN (SELECT id FROM sign_in_links WHERE expires_at < ? LIMIT ?)')
      .bind(before, limit)
      .run();

    return result.meta.changes;
  }

  async countCreatedSince(userId: string, since: string): Promise<number> {
    const row = await this.db
      .prepare('SELECT COUNT(*) AS total FROM sign_in_links WHERE user_id = ? AND created_at >= ?')
      .bind(userId, since)
      .first<{ total: number }>();

    return row?.total ?? 0;
  }
}
