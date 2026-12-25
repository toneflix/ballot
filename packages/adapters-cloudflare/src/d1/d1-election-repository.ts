import type { Election, ElectionRepository, ElectionStatus, Page, PageRequest } from '@ballot/app';
import { Pagination } from '@ballot/app';
import { pageBinds, toBool } from './rows';

interface ElectionRow {
  id: string;
  workspace_id: string;
  slug: string | null;
  title: string;
  status: ElectionStatus;
  opens_at: string | null;
  closes_at: string | null;
  sample: number;
  mock: number;
  created_at: string;
}

const toElection = (row: ElectionRow): Election => ({
  id: row.id,
  workspaceId: row.workspace_id,
  slug: row.slug ?? row.id,
  title: row.title,
  status: row.status,
  opensAt: row.opens_at,
  closesAt: row.closes_at,
  sample: toBool(row.sample),
  mock: toBool(row.mock),
  createdAt: row.created_at,
});

export class D1ElectionRepository implements ElectionRepository {
  constructor(private readonly db: D1Database) {}

  async findById(id: string): Promise<Election | null> {
    const row = await this.db.prepare('SELECT * FROM elections WHERE id = ?').bind(id).first<ElectionRow>();

    return row ? toElection(row) : null;
  }

  async findIdBySlug(slug: string): Promise<string | null> {
    const row = await this.db.prepare('SELECT id FROM elections WHERE slug = ?').bind(slug).first<{ id: string }>();

    return row?.id ?? null;
  }

  async listForWorkspace(workspaceId: string, page: PageRequest): Promise<Page<Election>> {
    const [cursor, limit] = pageBinds(page);
    const { results } = await this.db
      .prepare('SELECT * FROM elections WHERE workspace_id = ?1 AND (?2 IS NULL OR id > ?2) ORDER BY id LIMIT ?3')
      .bind(workspaceId, cursor, limit)
      .all<ElectionRow>();

    return Pagination.fromRows(results.map(toElection), page);
  }

  async listForMember(userId: string, workspaceId: string, page: PageRequest): Promise<Page<Election>> {
    const [cursor, limit] = pageBinds(page);
    const { results } = await this.db
      .prepare(
        `SELECT e.* FROM elections e
          WHERE e.workspace_id = ?2 AND (?3 IS NULL OR e.id > ?3)
            AND EXISTS (SELECT 1 FROM role_assignments r
                         WHERE r.user_id = ?1 AND r.scope_type = 'election' AND r.scope_id = e.id)
          ORDER BY e.id
          LIMIT ?4`,
      )
      .bind(userId, workspaceId, cursor, limit)
      .all<ElectionRow>();

    return Pagination.fromRows(results.map(toElection), page);
  }

  async create(election: Election): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO elections (id, workspace_id, slug, title, status, opens_at, closes_at, sample, mock, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        election.id,
        election.workspaceId,
        election.slug,
        election.title,
        election.status,
        election.opensAt,
        election.closesAt,
        election.sample ? 1 : 0,
        election.mock ? 1 : 0,
        election.createdAt,
      )
      .run();
  }

  async updateDetails(election: Election): Promise<void> {
    await this.db
      .prepare('UPDATE elections SET title = ?, opens_at = ?, closes_at = ? WHERE id = ?')
      .bind(election.title, election.opensAt, election.closesAt, election.id)
      .run();
  }

  async moveStage(election: Election, from: ElectionStatus): Promise<boolean> {
    const { meta } = await this.db
      .prepare('UPDATE elections SET status = ?, opens_at = ? WHERE id = ? AND status = ?')
      .bind(election.status, election.opensAt, election.id, from)
      .run();

    return meta.changes > 0;
  }

  async dueForOpening(now: string, cursor: string | null, limit: number): Promise<string[]> {
    const { results } = await this.db
      .prepare(
        `SELECT id FROM elections
          WHERE status IN ('nomination', 'accreditation')
            AND opens_at <= ?1 AND (closes_at IS NULL OR closes_at > ?1)
            AND (?2 IS NULL OR id > ?2)
          ORDER BY id
          LIMIT ?3`,
      )
      .bind(now, cursor, limit)
      .all<{ id: string }>();

    return results.map((row) => row.id);
  }
}
