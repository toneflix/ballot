import type { Page, PageRequest, Workspace, WorkspaceRepository } from '@ballot/app';
import { Pagination } from '@ballot/app';
import { pageBinds, toBool } from './rows';

interface WorkspaceRow {
  id: string;
  slug: string;
  name: string;
  country: string;
  phone_region: string;
  sample: number;
  created_at: string;
}

const toWorkspace = (row: WorkspaceRow): Workspace => ({
  id: row.id,
  slug: row.slug,
  name: row.name,
  country: row.country,
  phoneRegion: row.phone_region,
  sample: toBool(row.sample),
  createdAt: row.created_at,
});

export class D1WorkspaceRepository implements WorkspaceRepository {
  constructor(private readonly db: D1Database) {}

  async findById(id: string): Promise<Workspace | null> {
    const row = await this.db.prepare('SELECT * FROM workspaces WHERE id = ?').bind(id).first<WorkspaceRow>();

    return row ? toWorkspace(row) : null;
  }

  async findBySlug(slug: string): Promise<Workspace | null> {
    const row = await this.db.prepare('SELECT * FROM workspaces WHERE slug = ?').bind(slug).first<WorkspaceRow>();

    return row ? toWorkspace(row) : null;
  }

  async list(page: PageRequest): Promise<Page<Workspace>> {
    const [cursor, limit] = pageBinds(page);
    const { results } = await this.db
      .prepare('SELECT * FROM workspaces WHERE (?1 IS NULL OR id > ?1) ORDER BY id LIMIT ?2')
      .bind(cursor, limit)
      .all<WorkspaceRow>();

    return Pagination.fromRows(results.map(toWorkspace), page);
  }

  async listForMember(userId: string, page: PageRequest): Promise<Page<Workspace>> {
    const [cursor, limit] = pageBinds(page);
    const { results } = await this.db
      .prepare(
        `SELECT w.* FROM workspaces w
          WHERE w.id IN (
                  SELECT r.scope_id FROM role_assignments r
                   WHERE r.user_id = ?1 AND r.scope_type = 'workspace'
                  UNION
                  SELECT e.workspace_id FROM role_assignments r
                    JOIN elections e ON e.id = r.scope_id
                   WHERE r.user_id = ?1 AND r.scope_type = 'election')
            AND (?2 IS NULL OR w.id > ?2)
          ORDER BY w.id
          LIMIT ?3`,
      )
      .bind(userId, cursor, limit)
      .all<WorkspaceRow>();

    return Pagination.fromRows(results.map(toWorkspace), page);
  }

  async create(workspace: Workspace): Promise<void> {
    await this.db
      .prepare(
        'INSERT INTO workspaces (id, slug, name, country, phone_region, sample, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      )
      .bind(
        workspace.id,
        workspace.slug,
        workspace.name,
        workspace.country,
        workspace.phoneRegion,
        workspace.sample ? 1 : 0,
        workspace.createdAt,
      )
      .run();
  }

  async updateProfile(workspace: Workspace): Promise<void> {
    await this.db
      .prepare('UPDATE workspaces SET name = ?, country = ?, phone_region = ? WHERE id = ?')
      .bind(workspace.name, workspace.country, workspace.phoneRegion, workspace.id)
      .run();
  }
}
