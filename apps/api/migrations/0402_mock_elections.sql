-- Mock elections, and the made-up voters that belong to one and never join the registry.

ALTER TABLE elections ADD COLUMN mock INTEGER NOT NULL DEFAULT 0;
ALTER TABLE members ADD COLUMN mock_election_id TEXT REFERENCES elections (id) ON DELETE CASCADE;

CREATE INDEX members_mock_election ON members (mock_election_id);
