-- Test-only copy of the registry tables the admin and data track creates in 0101.
-- Deleted once that migration is on main.

CREATE TABLE members (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  email TEXT,
  phone TEXT,
  external_ref TEXT,
  attributes TEXT,
  sample INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT
);

CREATE UNIQUE INDEX members_workspace_ref ON members (workspace_id, external_ref) WHERE external_ref IS NOT NULL;
CREATE INDEX members_email ON members (email);
CREATE INDEX members_phone ON members (phone);

CREATE TABLE voter_list_entries (
  id TEXT PRIMARY KEY,
  election_id TEXT NOT NULL REFERENCES elections (id) ON DELETE CASCADE,
  member_id TEXT NOT NULL REFERENCES members (id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'listed' CHECK (status IN ('listed', 'removed')),
  created_at TEXT NOT NULL,
  UNIQUE (election_id, member_id)
);

CREATE TABLE offices (
  id TEXT PRIMARY KEY,
  election_id TEXT NOT NULL REFERENCES elections (id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  seats INTEGER NOT NULL DEFAULT 1,
  allow_abstain INTEGER NOT NULL DEFAULT 1,
  position INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE candidates (
  id TEXT PRIMARY KEY,
  election_id TEXT NOT NULL REFERENCES elections (id) ON DELETE CASCADE,
  office_id TEXT NOT NULL REFERENCES offices (id) ON DELETE CASCADE,
  member_id TEXT REFERENCES members (id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  photo_key TEXT,
  statement TEXT,
  position INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
