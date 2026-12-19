import type {
  AssignedRole,
  Page,
  PageRequest,
  Role,
  RoleAssignment,
  RoleAssignmentRecord,
  RoleAssignmentRepository,
  RoleGrant,
  Scope,
  ScopeType,
} from '@ballot/app';
import { Pagination } from '@ballot/app';
import { pageBinds } from './rows';

/** Upper bound on assignments one permission question can involve. */
const MAX_ASSIGNMENTS_PER_QUESTION = 200;

interface GrantRow {
  id: string;
  role: Role;
  scope_type: ScopeType;
  scope_id: string | null;
  scope_name: string | null;
  workspace_id: string | null;
}

interface AssignmentRow {
  id: string;
  user_id: string;
  role: Role;
  scope_type: ScopeType;
  scope_id: string | null;
  workspace_id: string | null;
  granted_by: string | null;
  created_at: string;
}

interface AssignedRow extends AssignmentRow {
  user_name: string;
  user_email: string;
  scope_name: string | null;
}

const toRecord = (row: AssignmentRow): RoleAssignmentRecord => ({
  id: row.id,
  userId: row.user_id,
  role: row.role,
  scopeType: row.scope_type,
  scopeId: row.scope_id,
  workspaceId: row.workspace_id,
  grantedBy: row.granted_by,
  createdAt: row.created_at,
});

export class D1RoleAssignmentRepository implements RoleAssignmentRepository {
  constructor(private readonly db: D1Database) {}

  /**
   * For an election target the workspace is read from the election row, never taken from the caller,
   * so a scope naming the wrong workspace cannot borrow another workspace's roles.
   * Rows come widest scope first, so the limit can only cut election roles.
   */
  async forUserAt(userId: string, scope: Scope): Promise<RoleAssignment[]> {
    const workspaceId = scope.type === 'system' ? null : scope.workspace_id;
    const electionId = scope.type === 'election' ? scope.election_id : null;

    const { results } = await this.db
      .prepare(
        `WITH target AS (
           SELECT COALESCE((SELECT workspace_id FROM elections WHERE id = ?3), CASE WHEN ?3 IS NULL THEN ?2 END) AS workspace_id
         )
         SELECT role, scope_type, scope_id, workspace_id FROM (
           SELECT r.role, r.scope_type, r.scope_id, NULL AS workspace_id, 0 AS depth
             FROM role_assignments r
            WHERE r.user_id = ?1 AND r.scope_type = 'system'
           UNION ALL
           SELECT r.role, r.scope_type, r.scope_id, r.scope_id, 1
             FROM role_assignments r, target t
            WHERE r.user_id = ?1 AND r.scope_type = 'workspace' AND r.scope_id = t.workspace_id
           UNION ALL
           SELECT r.role, r.scope_type, r.scope_id, e.workspace_id, 2
             FROM role_assignments r
             JOIN elections e ON e.id = r.scope_id
             JOIN target t ON e.workspace_id = t.workspace_id
            WHERE r.user_id = ?1 AND r.scope_type = 'election' AND (?3 IS NULL OR r.scope_id = ?3)
         )
         ORDER BY depth
         LIMIT ?4`,
      )
      .bind(userId, workspaceId, electionId, MAX_ASSIGNMENTS_PER_QUESTION)
      .all<RoleAssignment>();

    return results;
  }

  async listForUser(userId: string, page: PageRequest, workspaceId?: string): Promise<Page<RoleGrant>> {
    const [cursor, limit] = pageBinds(page);
    const { results } = await this.db
      .prepare(
        `SELECT r.id, r.role, r.scope_type, r.scope_id,
                COALESCE(w.name, e.title) AS scope_name,
                COALESCE(w.id, e.workspace_id) AS workspace_id
           FROM role_assignments r
           LEFT JOIN workspaces w ON r.scope_type = 'workspace' AND w.id = r.scope_id
           LEFT JOIN elections e ON r.scope_type = 'election' AND e.id = r.scope_id
          WHERE r.user_id = ?1 AND (?2 IS NULL OR r.id > ?2)
            AND (?4 IS NULL OR w.id = ?4 OR e.workspace_id = ?4)
          ORDER BY r.id
          LIMIT ?3`,
      )
      .bind(userId, cursor, limit, workspaceId ?? null)
      .all<GrantRow>();

    return Pagination.fromRows(
      results.map((row) => ({
        id: row.id,
        role: row.role,
        scopeType: row.scope_type,
        scopeId: row.scope_id,
        scopeName: row.scope_name,
        workspaceId: row.workspace_id,
      })),
      page,
    );
  }

  async findById(id: string): Promise<RoleAssignmentRecord | null> {
    const row = await this.db
      .prepare(
        `SELECT r.id, r.user_id, r.role, r.scope_type, r.scope_id, r.granted_by, r.created_at,
                CASE r.scope_type WHEN 'workspace' THEN r.scope_id ELSE e.workspace_id END AS workspace_id
           FROM role_assignments r
           LEFT JOIN elections e ON r.scope_type = 'election' AND e.id = r.scope_id
          WHERE r.id = ?`,
      )
      .bind(id)
      .first<AssignmentRow>();

    return row ? toRecord(row) : null;
  }

  async create(assignment: RoleAssignmentRecord): Promise<boolean> {
    const result = await this.db
      .prepare(
        `INSERT INTO role_assignments (id, user_id, role, scope_type, scope_id, granted_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT DO NOTHING`,
      )
      .bind(
        assignment.id,
        assignment.userId,
        assignment.role,
        assignment.scopeType,
        assignment.scopeId,
        assignment.grantedBy,
        assignment.createdAt,
      )
      .run();

    return result.meta.changes === 1;
  }

  async delete(id: string): Promise<void> {
    await this.db.prepare('DELETE FROM role_assignments WHERE id = ?').bind(id).run();
  }

  async listInWorkspace(workspaceId: string, page: PageRequest, electionId?: string): Promise<Page<AssignedRole>> {
    const [cursor, limit] = pageBinds(page);
    const { results } = await this.db
      .prepare(
        `SELECT r.id, r.user_id, r.role, r.scope_type, r.scope_id, r.granted_by, r.created_at,
                ?1 AS workspace_id, u.name AS user_name, u.email AS user_email,
                COALESCE(w.name, e.title) AS scope_name
           FROM role_assignments r
           JOIN users u ON u.id = r.user_id
           LEFT JOIN workspaces w ON r.scope_type = 'workspace' AND w.id = r.scope_id
           LEFT JOIN elections e ON r.scope_type = 'election' AND e.id = r.scope_id
          WHERE (w.id = ?1 OR e.workspace_id = ?1)
            AND (?3 IS NULL OR (r.scope_type = 'election' AND r.scope_id = ?3))
            AND (?2 IS NULL OR r.id > ?2)
          ORDER BY r.id
          LIMIT ?4`,
      )
      .bind(workspaceId, cursor, electionId ?? null, limit)
      .all<AssignedRow>();

    return Pagination.fromRows(
      results.map((row) => ({
        ...toRecord(row),
        user: { id: row.user_id, name: row.user_name, email: row.user_email },
        scopeName: row.scope_name,
      })),
      page,
    );
  }

  async countAt(role: Role, scopeId: string): Promise<number> {
    const row = await this.db
      .prepare('SELECT COUNT(*) AS total FROM role_assignments WHERE role = ? AND scope_id = ?')
      .bind(role, scopeId)
      .first<{ total: number }>();

    return row?.total ?? 0;
  }

  async electionRoleHeldByEmail(electionId: string, email: string): Promise<boolean> {
    const row = await this.db
      .prepare(
        `SELECT 1 AS held FROM role_assignments r
           JOIN users u ON u.id = r.user_id
          WHERE r.scope_type = 'election' AND r.scope_id = ? AND u.email = ?
          LIMIT 1`,
      )
      .bind(electionId, email)
      .first();

    return row !== null;
  }
}
