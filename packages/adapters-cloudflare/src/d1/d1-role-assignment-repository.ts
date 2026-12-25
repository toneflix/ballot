import type {
  Access,
  AssignedAccess,
  AssignedRole,
  Page,
  PageRequest,
  Permission,
  Role,
  RoleAssignment,
  RoleAssignmentRecord,
  RoleAssignmentRepository,
  RoleGrant,
  Scope,
  ScopeType,
} from '@ballot/app';
import { Pagination } from '@ballot/app';
import { permissionsFrom, permissionsOf } from './d1-custom-role-repository';
import { pageBinds } from './rows';

/** Upper bound on assignments one permission question can involve. */
const MAX_ASSIGNMENTS_PER_QUESTION = 200;

interface AccessRow {
  role: Role | null;
  custom_role_id: string | null;
  custom_role_name: string | null;
  permission: Permission | null;
}

interface HeldRow extends Omit<AccessRow, 'custom_role_name'> {
  custom_scope_type: ScopeType | null;
  custom_permissions: string | null;
  scope_type: ScopeType;
  scope_id: string | null;
  workspace_id: string | null;
}

interface GrantRow extends AccessRow {
  id: string;
  scope_type: ScopeType;
  scope_id: string | null;
  scope_name: string | null;
  workspace_id: string | null;
}

interface AssignmentRow extends AccessRow {
  id: string;
  user_id: string;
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

const ACCESS_COLUMNS = 'r.role, r.custom_role_id, c.name AS custom_role_name, r.permission';

const toAccess = (row: AccessRow): AssignedAccess => ({
  role: row.role,
  customRole: row.custom_role_id ? { id: row.custom_role_id, name: row.custom_role_name ?? '' } : null,
  permission: row.permission,
});

/** The access rules of a held assignment. A stored permission the domain no longer has grants nothing. */
const toRules = (row: HeldRow): Access | null => {
  if (row.role) {
    return { role: row.role };
  }
  if (row.custom_scope_type) {
    return { custom_role: { scope_type: row.custom_scope_type, permissions: permissionsFrom(row.custom_permissions) } };
  }

  const [permission] = permissionsFrom(row.permission);

  return permission ? { permission } : null;
};

const toRecord = (row: AssignmentRow): RoleAssignmentRecord => ({
  id: row.id,
  userId: row.user_id,
  ...toAccess(row),
  scopeType: row.scope_type,
  scopeId: row.scope_id,
  workspaceId: row.workspace_id,
  grantedBy: row.granted_by,
  createdAt: row.created_at,
});

const toAssigned = (row: AssignedRow): AssignedRole => ({
  ...toRecord(row),
  user: { id: row.user_id, name: row.user_name, email: row.user_email },
  scopeName: row.scope_name,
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
         SELECT r.role, r.permission, r.scope_type, r.scope_id, r.workspace_id, r.custom_role_id,
                c.scope_type AS custom_scope_type, ${permissionsOf('c')} AS custom_permissions
           FROM (
           SELECT r.role, r.custom_role_id, r.permission, r.scope_type, r.scope_id, NULL AS workspace_id, 0 AS depth
             FROM role_assignments r
            WHERE r.user_id = ?1 AND r.scope_type = 'system'
           UNION ALL
           SELECT r.role, r.custom_role_id, r.permission, r.scope_type, r.scope_id, r.scope_id, 1
             FROM role_assignments r, target t
            WHERE r.user_id = ?1 AND r.scope_type = 'workspace' AND r.scope_id = t.workspace_id
           UNION ALL
           SELECT r.role, r.custom_role_id, r.permission, r.scope_type, r.scope_id, e.workspace_id, 2
             FROM role_assignments r
             JOIN elections e ON e.id = r.scope_id
             JOIN target t ON e.workspace_id = t.workspace_id
            WHERE r.user_id = ?1 AND r.scope_type = 'election' AND (?3 IS NULL OR r.scope_id = ?3)
         ) r
         LEFT JOIN custom_roles c ON c.id = r.custom_role_id
         ORDER BY r.depth
         LIMIT ?4`,
      )
      .bind(userId, workspaceId, electionId, MAX_ASSIGNMENTS_PER_QUESTION)
      .all<HeldRow>();

    return results.flatMap((row) => {
      const access = toRules(row);

      return access
        ? [{ ...access, scope_type: row.scope_type, scope_id: row.scope_id, workspace_id: row.workspace_id }]
        : [];
    });
  }

  async listForUser(userId: string, page: PageRequest, workspaceId?: string): Promise<Page<RoleGrant>> {
    const [cursor, limit] = pageBinds(page);
    const { results } = await this.db
      .prepare(
        `SELECT r.id, ${ACCESS_COLUMNS}, r.scope_type, r.scope_id,
                COALESCE(w.name, e.title) AS scope_name,
                COALESCE(w.id, e.workspace_id) AS workspace_id
           FROM role_assignments r
           LEFT JOIN workspaces w ON r.scope_type = 'workspace' AND w.id = r.scope_id
           LEFT JOIN elections e ON r.scope_type = 'election' AND e.id = r.scope_id
           LEFT JOIN custom_roles c ON c.id = r.custom_role_id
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
        ...toAccess(row),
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
        `SELECT r.id, r.user_id, ${ACCESS_COLUMNS}, r.scope_type, r.scope_id, r.granted_by, r.created_at,
                CASE r.scope_type WHEN 'workspace' THEN r.scope_id ELSE e.workspace_id END AS workspace_id
           FROM role_assignments r
           LEFT JOIN elections e ON r.scope_type = 'election' AND e.id = r.scope_id
           LEFT JOIN custom_roles c ON c.id = r.custom_role_id
          WHERE r.id = ?`,
      )
      .bind(id)
      .first<AssignmentRow>();

    return row ? toRecord(row) : null;
  }

  async create(assignment: RoleAssignmentRecord): Promise<boolean> {
    const result = await this.db
      .prepare(
        `INSERT INTO role_assignments (id, user_id, role, custom_role_id, permission, scope_type, scope_id, granted_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT DO NOTHING`,
      )
      .bind(
        assignment.id,
        assignment.userId,
        assignment.role,
        assignment.customRole?.id ?? null,
        assignment.permission,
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
        `SELECT r.id, r.user_id, ${ACCESS_COLUMNS}, r.scope_type, r.scope_id, r.granted_by, r.created_at,
                ?1 AS workspace_id, u.name AS user_name, u.email AS user_email,
                COALESCE(w.name, e.title) AS scope_name
           FROM role_assignments r
           JOIN users u ON u.id = r.user_id
           LEFT JOIN workspaces w ON r.scope_type = 'workspace' AND w.id = r.scope_id
           LEFT JOIN elections e ON r.scope_type = 'election' AND e.id = r.scope_id
           LEFT JOIN custom_roles c ON c.id = r.custom_role_id
          WHERE (w.id = ?1 OR e.workspace_id = ?1)
            AND (?3 IS NULL OR (r.scope_type = 'election' AND r.scope_id = ?3))
            AND (?2 IS NULL OR r.id > ?2)
          ORDER BY r.id
          LIMIT ?4`,
      )
      .bind(workspaceId, cursor, electionId ?? null, limit)
      .all<AssignedRow>();

    return Pagination.fromRows(results.map(toAssigned), page);
  }

  async listOnSystem(page: PageRequest): Promise<Page<AssignedRole>> {
    const [cursor, limit] = pageBinds(page);
    const { results } = await this.db
      .prepare(
        `SELECT r.id, r.user_id, ${ACCESS_COLUMNS}, r.scope_type, r.scope_id, r.granted_by, r.created_at,
                NULL AS workspace_id, u.name AS user_name, u.email AS user_email, NULL AS scope_name
           FROM role_assignments r
           JOIN users u ON u.id = r.user_id
           LEFT JOIN custom_roles c ON c.id = r.custom_role_id
          WHERE r.scope_type = 'system' AND (?1 IS NULL OR r.id > ?1)
          ORDER BY r.id
          LIMIT ?2`,
      )
      .bind(cursor, limit)
      .all<AssignedRow>();

    return Pagination.fromRows(results.map(toAssigned), page);
  }

  async countAt(role: Role, scopeId: string | null): Promise<number> {
    const row = await this.db
      .prepare(
        'SELECT COUNT(*) AS total FROM role_assignments WHERE role = ?1 AND (scope_id = ?2 OR (?2 IS NULL AND scope_id IS NULL))',
      )
      .bind(role, scopeId)
      .first<{ total: number }>();

    return row?.total ?? 0;
  }

  async countHoldersOn(electionId: string, permission: Permission, roles: Role[]): Promise<number> {
    const row = await this.db
      .prepare(
        `SELECT COUNT(DISTINCT r.user_id) AS total FROM role_assignments r
          WHERE r.scope_type = 'election' AND r.scope_id = ?1
            AND (r.permission = ?2
              OR r.role IN (SELECT value FROM json_each(?3))
              OR EXISTS (SELECT 1 FROM custom_role_permissions p
                          WHERE p.role_id = r.custom_role_id AND p.permission = ?2))`,
      )
      .bind(electionId, permission, JSON.stringify(roles))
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
