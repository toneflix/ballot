-- Accounts, sessions, workspaces, elections, role assignments and the audit log.
-- Plain SQL with no SQLite-only features, so it maps onto Postgres one to one.

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  sample INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX sessions_user_id ON sessions (user_id);
CREATE INDEX sessions_expires_at ON sessions (expires_at);

CREATE TABLE sign_in_links (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX sign_in_links_user_created ON sign_in_links (user_id, created_at);
CREATE INDEX sign_in_links_expires_at ON sign_in_links (expires_at);

CREATE TABLE workspaces (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  country TEXT NOT NULL,
  phone_region TEXT NOT NULL,
  logo_key TEXT,
  color_scheme TEXT,
  sample INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE elections (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'nomination', 'accreditation', 'open', 'closed', 'published')),
  opens_at TEXT,
  closes_at TEXT,
  sample INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE INDEX elections_workspace_id ON elections (workspace_id, id);

CREATE TABLE role_assignments (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN (
    'super_admin', 'support', 'owner', 'admin', 'registrar',
    'election_manager', 'umpire', 'accreditation_officer', 'observer'
  )),
  scope_type TEXT NOT NULL CHECK (scope_type IN ('system', 'workspace', 'election')),
  scope_id TEXT,
  granted_by TEXT REFERENCES users (id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  CHECK ((scope_type = 'system') = (scope_id IS NULL))
);

CREATE UNIQUE INDEX role_assignments_scoped_unique
  ON role_assignments (user_id, role, scope_type, scope_id) WHERE scope_id IS NOT NULL;
CREATE UNIQUE INDEX role_assignments_system_unique
  ON role_assignments (user_id, role) WHERE scope_type = 'system';
CREATE INDEX role_assignments_scope ON role_assignments (scope_type, scope_id);
CREATE INDEX role_assignments_user_scope ON role_assignments (user_id, scope_type, scope_id);
CREATE INDEX role_assignments_user_id ON role_assignments (user_id, id);

CREATE TABLE audit_events (
  seq INTEGER PRIMARY KEY,
  id TEXT NOT NULL UNIQUE,
  actor_id TEXT,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT,
  payload TEXT NOT NULL,
  occurred_at TEXT NOT NULL,
  prev_hash TEXT NOT NULL,
  hash TEXT NOT NULL UNIQUE
);
