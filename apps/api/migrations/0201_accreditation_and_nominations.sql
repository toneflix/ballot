-- Accreditation (policies, one-time codes, voter passes, ID reviews) and candidate nominations.
-- Reads the registry tables from 01xx: members, voter_list_entries, offices.

CREATE TABLE accreditation_policies (
  election_id TEXT PRIMARY KEY REFERENCES elections (id) ON DELETE CASCADE,
  methods TEXT NOT NULL,
  fallback INTEGER NOT NULL DEFAULT 1,
  identity_check TEXT NOT NULL DEFAULT 'none' CHECK (identity_check IN ('none', 'member_number')),
  starts_at TEXT,
  ends_at TEXT,
  updated_by TEXT REFERENCES users (id) ON DELETE SET NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE otp_challenges (
  id TEXT PRIMARY KEY,
  election_id TEXT NOT NULL REFERENCES elections (id) ON DELETE CASCADE,
  entry_id TEXT REFERENCES voter_list_entries (id) ON DELETE CASCADE,
  contact_hash TEXT NOT NULL,
  purpose TEXT NOT NULL CHECK (purpose IN ('vote', 'nominate')),
  channel TEXT NOT NULL CHECK (channel IN ('email', 'sms')),
  sent_to TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  expires_at TEXT NOT NULL,
  verified_at TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX otp_challenges_entry_created ON otp_challenges (entry_id, created_at);
CREATE INDEX otp_challenges_contact_created ON otp_challenges (contact_hash, created_at);
CREATE INDEX otp_challenges_expires_at ON otp_challenges (expires_at);

CREATE TABLE voter_passes (
  id TEXT PRIMARY KEY,
  election_id TEXT NOT NULL REFERENCES elections (id) ON DELETE CASCADE,
  entry_id TEXT NOT NULL REFERENCES voter_list_entries (id) ON DELETE CASCADE,
  purpose TEXT NOT NULL CHECK (purpose IN ('vote', 'nominate')),
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX voter_passes_expires_at ON voter_passes (expires_at);

CREATE TABLE accreditations (
  id TEXT PRIMARY KEY,
  election_id TEXT NOT NULL REFERENCES elections (id) ON DELETE CASCADE,
  entry_id TEXT NOT NULL UNIQUE REFERENCES voter_list_entries (id) ON DELETE CASCADE,
  method TEXT NOT NULL CHECK (method IN ('email_code', 'sms_code', 'id_review')),
  verified_at TEXT NOT NULL,
  reviewed_by TEXT REFERENCES users (id) ON DELETE SET NULL
);

CREATE INDEX accreditations_election ON accreditations (election_id);

CREATE TABLE id_reviews (
  id TEXT PRIMARY KEY,
  election_id TEXT NOT NULL REFERENCES elections (id) ON DELETE CASCADE,
  entry_id TEXT REFERENCES voter_list_entries (id) ON DELETE SET NULL,
  full_name TEXT NOT NULL,
  member_ref TEXT,
  contact TEXT,
  photo_key TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  claimed_at TEXT,
  note TEXT,
  reviewed_by TEXT REFERENCES users (id) ON DELETE SET NULL,
  reviewed_at TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX id_reviews_queue ON id_reviews (election_id, status, id);
CREATE INDEX id_reviews_entry_status ON id_reviews (entry_id, status);

CREATE TABLE nomination_settings (
  election_id TEXT PRIMARY KEY REFERENCES elections (id) ON DELETE CASCADE,
  who TEXT NOT NULL DEFAULT 'listed_voters' CHECK (who IN ('listed_voters', 'accredited_voters', 'anyone')),
  seconders_required INTEGER NOT NULL DEFAULT 2,
  per_person_per_office INTEGER NOT NULL DEFAULT 1,
  allow_self INTEGER NOT NULL DEFAULT 0,
  show_public INTEGER NOT NULL DEFAULT 0,
  opens_at TEXT,
  closes_at TEXT,
  closed_at TEXT,
  updated_by TEXT REFERENCES users (id) ON DELETE SET NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE nominations (
  id TEXT PRIMARY KEY,
  election_id TEXT NOT NULL REFERENCES elections (id) ON DELETE CASCADE,
  office_id TEXT NOT NULL REFERENCES offices (id) ON DELETE CASCADE,
  nominee_member_id TEXT NOT NULL REFERENCES members (id) ON DELETE CASCADE,
  nominator_entry_id TEXT REFERENCES voter_list_entries (id) ON DELETE SET NULL,
  nominator_name TEXT NOT NULL,
  reason TEXT NOT NULL,
  statement TEXT,
  photo_key TEXT,
  nominee_token_hash TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'approved', 'rejected', 'withdrawn')),
  seconds INTEGER NOT NULL DEFAULT 0,
  accepted_at TEXT,
  decision_note TEXT,
  decided_by TEXT REFERENCES users (id) ON DELETE SET NULL,
  decided_at TEXT,
  candidate_id TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX nominations_election_office ON nominations (election_id, office_id, id);
CREATE INDEX nominations_nominator ON nominations (office_id, nominator_entry_id);
CREATE UNIQUE INDEX nominations_live_nominee
  ON nominations (office_id, nominee_member_id) WHERE status IN ('open', 'approved');

CREATE TABLE nomination_seconds (
  nomination_id TEXT NOT NULL REFERENCES nominations (id) ON DELETE CASCADE,
  entry_id TEXT NOT NULL REFERENCES voter_list_entries (id) ON DELETE CASCADE,
  seconded_at TEXT NOT NULL,
  PRIMARY KEY (nomination_id, entry_id)
);
