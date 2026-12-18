import type { MappingPreset, MappingPresets } from '@ballot/app';
import { parseJson } from './rows';

export class D1MappingPresets implements MappingPresets {
  constructor(private readonly db: D1Database) {}

  async find(workspaceId: string): Promise<MappingPreset | null> {
    const row = await this.db
      .prepare('SELECT headers, mapping FROM import_mapping_presets WHERE workspace_id = ?')
      .bind(workspaceId)
      .first<{ headers: string; mapping: string }>();

    return row ? { headers: parseJson(row.headers, []), mapping: parseJson(row.mapping, { columns: [] }) } : null;
  }

  async save(workspaceId: string, preset: MappingPreset, now: string): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO import_mapping_presets (workspace_id, headers, mapping, updated_at) VALUES (?1, ?2, ?3, ?4)
         ON CONFLICT (workspace_id) DO UPDATE SET headers = ?2, mapping = ?3, updated_at = ?4`,
      )
      .bind(workspaceId, JSON.stringify(preset.headers), JSON.stringify(preset.mapping), now)
      .run();
  }
}
