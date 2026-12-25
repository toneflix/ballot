-- Ballot boxes and stored files whose database rows a reset removed, waiting to be deleted.

CREATE TABLE storage_cleanups (
  kind TEXT NOT NULL CHECK (kind IN ('ballot_box', 'files')),
  target TEXT NOT NULL,
  PRIMARY KEY (kind, target)
);
