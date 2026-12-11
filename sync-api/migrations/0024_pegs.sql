CREATE TABLE IF NOT EXISTS pegs (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  spot_id TEXT NOT NULL DEFAULT '',
  name TEXT NOT NULL DEFAULT '',
  section TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  depth_m REAL,
  distance_m REAL,
  created_at TEXT NOT NULL DEFAULT '',
  updated_at_ms INTEGER NOT NULL,
  deleted_at TEXT,
  PRIMARY KEY (user_id, id)
);

CREATE INDEX IF NOT EXISTS idx_pegs_user_updated_id
  ON pegs(user_id, updated_at_ms, id);

ALTER TABLE catches ADD COLUMN peg_id TEXT;
ALTER TABLE sessions ADD COLUMN peg_id TEXT;
