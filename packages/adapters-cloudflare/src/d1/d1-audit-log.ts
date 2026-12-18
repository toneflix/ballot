import { type AuditEvent, type AuditLog, type Page, type PageRequest, Pagination } from '@ballot/app';

interface AuditRow {
  seq: number;
  id: string;
  actor_id: string | null;
  actor_name: string | null;
  workspace_id: string | null;
  action: string;
  target_type: string;
  target_id: string | null;
  payload: string;
  occurred_at: string;
  prev_hash: string;
  hash: string;
}

const EVENT_COLUMNS = `a.seq, a.id, a.actor_id, a.workspace_id, a.action, a.target_type, a.target_id, a.payload,
  a.occurred_at, a.prev_hash, a.hash`;

const toEvent = (row: AuditRow): AuditEvent => ({
  seq: row.seq,
  id: row.id,
  actorId: row.actor_id,
  actorName: row.actor_name,
  workspaceId: row.workspace_id,
  action: row.action,
  targetType: row.target_type,
  targetId: row.target_id,
  payload: JSON.parse(row.payload),
  occurredAt: row.occurred_at,
  prevHash: row.prev_hash,
  hash: row.hash,
});

export class D1AuditLog implements AuditLog {
  constructor(private readonly db: D1Database) {}

  async listForWorkspace(workspaceId: string, page: PageRequest, targetId?: string): Promise<Page<AuditEvent>> {
    const before = page.cursor && /^\d+$/.test(page.cursor) ? Number(page.cursor) : null;
    const { results } = await this.db
      .prepare(
        `SELECT ${EVENT_COLUMNS}, u.name AS actor_name
           FROM audit_events a LEFT JOIN users u ON u.id = a.actor_id
          WHERE a.workspace_id = ?1 AND (?2 IS NULL OR a.seq < ?2) AND (?3 IS NULL OR a.target_id = ?3)
          ORDER BY a.seq DESC
          LIMIT ?4`,
      )
      .bind(workspaceId, before, targetId ?? null, page.limit + 1)
      .all<AuditRow>();

    return Pagination.fromRows(results.map(toEvent), page, (event) => String(event.seq));
  }

  async chainSlice(afterSeq: number, limit: number): Promise<{ previous: AuditEvent | null; events: AuditEvent[] }> {
    const { results } = await this.db
      .prepare(
        `SELECT ${EVENT_COLUMNS}, NULL AS actor_name FROM audit_events a WHERE a.seq >= ?1 ORDER BY a.seq LIMIT ?2`,
      )
      .bind(afterSeq, limit + 1)
      .all<AuditRow>();

    const rows = results.map(toEvent);
    const previous = rows[0]?.seq === afterSeq ? rows[0] : null;

    return { previous, events: previous ? rows.slice(1) : rows.slice(0, limit) };
  }
}
