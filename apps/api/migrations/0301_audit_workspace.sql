-- Ties audit events to the workspace they happened in, so a workspace's log is one indexed range.

ALTER TABLE audit_events ADD COLUMN workspace_id TEXT;

CREATE INDEX audit_events_workspace_seq ON audit_events (workspace_id, seq);
