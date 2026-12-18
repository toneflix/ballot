-- Ballots, the member registry, election voter lists and staged imports.
-- Plain SQL with no SQLite-only features, so it maps onto Postgres one to one.

CREATE TABLE offices (
  id TEXT PRIMARY KEY,
  election_id TEXT NOT NULL REFERENCES elections (id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  seats INTEGER NOT NULL DEFAULT 1 CHECK (seats >= 1),
  allow_abstain INTEGER NOT NULL DEFAULT 1,
  position INTEGER NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX offices_election ON offices (election_id, position);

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

CREATE INDEX members_workspace ON members (workspace_id, id);
CREATE INDEX members_workspace_email ON members (workspace_id, email);
CREATE INDEX members_workspace_phone ON members (workspace_id, phone);
CREATE UNIQUE INDEX members_workspace_external_ref
  ON members (workspace_id, external_ref) WHERE external_ref IS NOT NULL;

CREATE TABLE candidates (
  id TEXT PRIMARY KEY,
  election_id TEXT NOT NULL REFERENCES elections (id) ON DELETE CASCADE,
  office_id TEXT NOT NULL REFERENCES offices (id) ON DELETE CASCADE,
  member_id TEXT REFERENCES members (id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  photo_key TEXT,
  statement TEXT,
  position INTEGER NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX candidates_election ON candidates (election_id, office_id, position);
CREATE INDEX candidates_office ON candidates (office_id, position);
CREATE INDEX candidates_member ON candidates (member_id);

CREATE TABLE voter_list_entries (
  id TEXT PRIMARY KEY,
  election_id TEXT NOT NULL REFERENCES elections (id) ON DELETE CASCADE,
  member_id TEXT NOT NULL REFERENCES members (id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'listed' CHECK (status IN ('listed', 'removed')),
  created_at TEXT NOT NULL,
  UNIQUE (election_id, member_id)
);

CREATE INDEX voter_list_entries_election ON voter_list_entries (election_id, id);
CREATE INDEX voter_list_entries_election_status ON voter_list_entries (election_id, status);
CREATE INDEX voter_list_entries_member ON voter_list_entries (member_id);

CREATE TABLE import_jobs (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
  election_id TEXT REFERENCES elections (id) ON DELETE CASCADE,
  file_key TEXT NOT NULL,
  file_name TEXT NOT NULL,
  format TEXT NOT NULL CHECK (format IN ('csv', 'vcf', 'xlsx')),
  sheet TEXT,
  mapping TEXT,
  status TEXT NOT NULL CHECK (status IN (
    'mapping', 'staging', 'review', 'committing', 'committed', 'failed', 'cancelled'
  )),
  total_rows INTEGER NOT NULL DEFAULT 0,
  staged_rows INTEGER NOT NULL DEFAULT 0,
  committed_rows INTEGER NOT NULL DEFAULT 0,
  new_rows INTEGER NOT NULL DEFAULT 0,
  update_rows INTEGER NOT NULL DEFAULT 0,
  duplicate_rows INTEGER NOT NULL DEFAULT 0,
  invalid_rows INTEGER NOT NULL DEFAULT 0,
  flagged_rows INTEGER NOT NULL DEFAULT 0,
  error TEXT,
  created_by TEXT NOT NULL REFERENCES users (id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX import_jobs_workspace ON import_jobs (workspace_id, id);

CREATE TABLE import_rows (
  job_id TEXT NOT NULL REFERENCES import_jobs (id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  row_number INTEGER NOT NULL,
  cells TEXT NOT NULL,
  input TEXT NOT NULL,
  full_name TEXT,
  email TEXT,
  phone TEXT,
  external_ref TEXT,
  attributes TEXT,
  issues TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('new', 'update', 'duplicate', 'invalid')),
  flagged INTEGER NOT NULL DEFAULT 0,
  match_member_id TEXT,
  match_row_number INTEGER,
  resolution TEXT CHECK (resolution IN ('merge', 'keep_both', 'skip')),
  new_member_id TEXT NOT NULL,
  entry_id TEXT NOT NULL,
  committed_member_id TEXT,
  PRIMARY KEY (job_id, position)
);

CREATE UNIQUE INDEX import_rows_number ON import_rows (job_id, row_number);
CREATE INDEX import_rows_status ON import_rows (job_id, status, row_number);
CREATE INDEX import_rows_flagged ON import_rows (job_id, flagged, row_number);
CREATE INDEX import_rows_email ON import_rows (job_id, email);
CREATE INDEX import_rows_phone ON import_rows (job_id, phone);
CREATE INDEX import_rows_external_ref ON import_rows (job_id, external_ref);

CREATE TABLE import_mapping_presets (
  workspace_id TEXT PRIMARY KEY REFERENCES workspaces (id) ON DELETE CASCADE,
  headers TEXT NOT NULL,
  mapping TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
