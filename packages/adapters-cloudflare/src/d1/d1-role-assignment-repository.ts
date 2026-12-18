import type {
  Page,
  PageRequest,
  Role,
  RoleAssignment,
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
}
