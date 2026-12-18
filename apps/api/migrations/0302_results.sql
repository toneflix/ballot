-- Results settings and lifecycle on each election, and the umpires' sign-off of the final count.

ALTER TABLE elections ADD COLUMN results_visibility TEXT NOT NULL DEFAULT 'live'
  CHECK (results_visibility IN ('live', 'after_close'));
ALTER TABLE elections ADD COLUMN closed_at TEXT;
ALTER TABLE elections ADD COLUMN published_at TEXT;
ALTER TABLE elections ADD COLUMN final_sequence INTEGER;
ALTER TABLE elections ADD COLUMN close_failed_at TEXT;

CREATE INDEX elections_status_closes_at ON elections (status, closes_at);

CREATE TABLE result_signatures (
  election_id TEXT NOT NULL REFERENCES elections (id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  sequence INTEGER NOT NULL,
  ballot_root TEXT NOT NULL,
  signed_at TEXT NOT NULL,
  PRIMARY KEY (election_id, user_id)
);
