-- Custom roles, and assignments that give a built-in role, a custom role or a single permission.
-- A custom role without a workspace is shared: every workspace can assign it.

CREATE TABLE custom_roles (
  id TEXT PRIMARY KEY,
  workspace_id TEXT REFERENCES workspaces (id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  scope_type TEXT NOT NULL CHECK (scope_type IN ('system', 'workspace', 'election')),
  created_at TEXT NOT NULL,
  CHECK (scope_type <> 'system' OR workspace_id IS NULL)
);

CREATE UNIQUE INDEX custom_roles_workspace_name ON custom_roles (workspace_id, name) WHERE workspace_id IS NOT NULL;
CREATE UNIQUE INDEX custom_roles_shared_name ON custom_roles (name) WHERE workspace_id IS NULL;

CREATE TABLE custom_role_permissions (
  role_id TEXT NOT NULL REFERENCES custom_roles (id) ON DELETE CASCADE,
  permission TEXT NOT NULL,
  PRIMARY KEY (role_id, permission)
);

CREATE TABLE role_assignments_next (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  role TEXT CHECK (role IN (
    'super_admin', 'support', 'owner', 'admin', 'registrar',
    'election_manager', 'umpire', 'accreditation_officer', 'observer'
  )),
  custom_role_id TEXT REFERENCES custom_roles (id) ON DELETE CASCADE,
  permission TEXT,
  scope_type TEXT NOT NULL CHECK (scope_type IN ('system', 'workspace', 'election')),
  scope_id TEXT,
  granted_by TEXT REFERENCES users (id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  CHECK ((scope_type = 'system') = (scope_id IS NULL)),
  CHECK (
    (CASE WHEN role IS NULL THEN 0 ELSE 1 END)
    + (CASE WHEN custom_role_id IS NULL THEN 0 ELSE 1 END)
    + (CASE WHEN permission IS NULL THEN 0 ELSE 1 END) = 1
  )
);

INSERT INTO role_assignments_next (id, user_id, role, scope_type, scope_id, granted_by, created_at)
SELECT id, user_id, role, scope_type, scope_id, granted_by, created_at FROM role_assignments;

DROP TABLE role_assignments;
ALTER TABLE role_assignments_next RENAME TO role_assignments;

CREATE UNIQUE INDEX role_assignments_scoped_unique
  ON role_assignments (user_id, role, scope_type, scope_id) WHERE scope_id IS NOT NULL;
CREATE UNIQUE INDEX role_assignments_system_unique
  ON role_assignments (user_id, role) WHERE scope_type = 'system';
CREATE UNIQUE INDEX role_assignments_scoped_custom_unique
  ON role_assignments (user_id, custom_role_id, scope_type, scope_id) WHERE scope_id IS NOT NULL;
CREATE UNIQUE INDEX role_assignments_system_custom_unique
  ON role_assignments (user_id, custom_role_id) WHERE scope_type = 'system';
CREATE UNIQUE INDEX role_assignments_scoped_permission_unique
  ON role_assignments (user_id, permission, scope_type, scope_id) WHERE scope_id IS NOT NULL;
CREATE UNIQUE INDEX role_assignments_system_permission_unique
  ON role_assignments (user_id, permission) WHERE scope_type = 'system';
CREATE INDEX role_assignments_scope ON role_assignments (scope_type, scope_id);
CREATE INDEX role_assignments_user_scope ON role_assignments (user_id, scope_type, scope_id);
CREATE INDEX role_assignments_user_id ON role_assignments (user_id, id);
CREATE INDEX role_assignments_custom_role ON role_assignments (custom_role_id) WHERE custom_role_id IS NOT NULL;
