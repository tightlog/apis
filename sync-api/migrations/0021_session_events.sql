CREATE TABLE IF NOT EXISTS session_events (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  session_id TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL DEFAULT '',
  at TEXT NOT NULL DEFAULT '',
  line TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  converted INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT '',
  updated_at_ms INTEGER NOT NULL,
  deleted_at TEXT,
  PRIMARY KEY (user_id, id)
);

CREATE INDEX IF NOT EXISTS idx_session_events_user_updated_id
  ON session_events(user_id, updated_at_ms, id);
