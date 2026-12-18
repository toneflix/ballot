import type { BrandingRecord, BrandingRepository } from '@ballot/app';

export class D1BrandingRepository implements BrandingRepository {
  constructor(private readonly db: D1Database) {}

  async find(workspaceId: string): Promise<BrandingRecord | null> {
    const row = await this.db
      .prepare('SELECT logo_key, color_scheme FROM workspaces WHERE id = ?')
      .bind(workspaceId)
      .first<{ logo_key: string | null; color_scheme: string | null }>();

    return row ? { logoKey: row.logo_key, colorScheme: row.color_scheme } : null;
  }

  async setColorScheme(workspaceId: string, value: string): Promise<void> {
    await this.db.prepare('UPDATE workspaces SET color_scheme = ?2 WHERE id = ?1').bind(workspaceId, value).run();
  }

  async setLogoKey(workspaceId: string, key: string | null): Promise<void> {
    await this.db.prepare('UPDATE workspaces SET logo_key = ?2 WHERE id = ?1').bind(workspaceId, key).run();
  }
}
