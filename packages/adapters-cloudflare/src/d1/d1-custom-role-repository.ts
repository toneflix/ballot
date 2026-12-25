import type { CustomRole, CustomRoleRepository, Page, PageRequest, Permission, ScopeType } from '@ballot/app';
import { Pagination, PERMISSIONS } from '@ballot/app';
import { pageBinds } from './rows';

interface CustomRoleRow {
  id: string;
  workspace_id: string | null;
  name: string;
  description: string | null;
  scope_type: ScopeType;
  permissions: string | null;
  created_at: string;
}

/** SQL for the comma-separated permissions of the custom role aliased `alias`. */
export const permissionsOf = (alias: string) =>
  `(SELECT GROUP_CONCAT(p.permission, ',') FROM custom_role_permissions p WHERE p.role_id = ${alias}.id)`;

/** Reads a comma-separated permission list, skipping names the domain no longer has. */
export const permissionsFrom = (list: string | null): Permission[] => {
  const names = new Set((list ?? '').split(','));

  return PERMISSIONS.filter((permission) => names.has(permission));
};

const COLUMNS = `c.id, c.workspace_id, c.name, c.description, c.scope_type, c.created_at, ${permissionsOf('c')} AS permissions`;

const toRole = (row: CustomRoleRow): CustomRole => ({
  id: row.id,
  workspaceId: row.workspace_id,
  name: row.name,
  description: row.description,
  scopeType: row.scope_type,
  permissions: permissionsFrom(row.permissions),
  createdAt: row.created_at,
});

export class D1CustomRoleRepository implements CustomRoleRepository {
  constructor(private readonly db: D1Database) {}

  async findById(id: string): Promise<CustomRole | null> {
    const row = await this.db
      .prepare(`SELECT ${COLUMNS} FROM custom_roles c WHERE c.id = ?`)
      .bind(id)
      .first<CustomRoleRow>();

    return row ? toRole(row) : null;
  }

  async listForWorkspace(workspaceId: string, page: PageRequest): Promise<Page<CustomRole>> {
    const [cursor, limit] = pageBinds(page);
    const { results } = await this.db
      .prepare(
        `SELECT ${COLUMNS} FROM custom_roles c
          WHERE (c.workspace_id = ?1 OR (c.workspace_id IS NULL AND c.scope_type <> 'system'))
            AND (?2 IS NULL OR c.id > ?2)
          ORDER BY c.id
          LIMIT ?3`,
      )
      .bind(workspaceId, cursor, limit)
      .all<CustomRoleRow>();

    return Pagination.fromRows(results.map(toRole), page);
  }

  async listShared(page: PageRequest): Promise<Page<CustomRole>> {
    const [cursor, limit] = pageBinds(page);
    const { results } = await this.db
      .prepare(
        `SELECT ${COLUMNS} FROM custom_roles c
          WHERE c.workspace_id IS NULL AND (?1 IS NULL OR c.id > ?1)
          ORDER BY c.id
          LIMIT ?2`,
      )
      .bind(cursor, limit)
      .all<CustomRoleRow>();

    return Pagination.fromRows(results.map(toRole), page);
  }

  async create(role: CustomRole): Promise<boolean> {
    const [created] = await this.db.batch([
      this.db
        .prepare(
          `INSERT INTO custom_roles (id, workspace_id, name, description, scope_type, created_at)
           VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT DO NOTHING`,
        )
        .bind(role.id, role.workspaceId, role.name, role.description, role.scopeType, role.createdAt),
      ...this.addPermissions(role),
    ]);

    return created?.meta.changes === 1;
  }

  /** The permissions change only when the row took the new name, so a clash leaves the role untouched. */
  async update(role: CustomRole): Promise<boolean> {
    const [updated] = await this.db.batch([
      this.db
        .prepare(
          `UPDATE custom_roles SET name = ?2, description = ?3
            WHERE id = ?1
              AND NOT EXISTS (SELECT 1 FROM custom_roles o
                               WHERE o.id <> ?1 AND o.name = ?2
                                 AND COALESCE(o.workspace_id, '') = COALESCE(custom_roles.workspace_id, ''))`,
        )
        .bind(role.id, role.name, role.description),
      this.db
        .prepare(
          `DELETE FROM custom_role_permissions
            WHERE role_id = ?1 AND EXISTS (SELECT 1 FROM custom_roles WHERE id = ?1 AND name = ?2)`,
        )
        .bind(role.id, role.name),
      ...this.addPermissions(role),
    ]);

    return updated?.meta.changes === 1;
  }

  async deleteUnassigned(id: string): Promise<boolean> {
    const result = await this.db
      .prepare(
        `DELETE FROM custom_roles
          WHERE id = ?1 AND NOT EXISTS (SELECT 1 FROM role_assignments WHERE custom_role_id = ?1)`,
      )
      .bind(id)
      .run();

    return result.meta.changes > 0;
  }

  /** One statement per permission; each writes nothing unless the role is stored under this name. */
  private addPermissions(role: CustomRole): D1PreparedStatement[] {
    return role.permissions.map((permission) =>
      this.db
        .prepare(
          `INSERT INTO custom_role_permissions (role_id, permission)
           SELECT id, ?3 FROM custom_roles WHERE id = ?1 AND name = ?2`,
        )
        .bind(role.id, role.name, permission),
    );
  }
}
