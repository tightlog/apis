CREATE TABLE IF NOT EXISTS rigs (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  rod TEXT NOT NULL DEFAULT '',
  reel TEXT NOT NULL DEFAULT '',
  line TEXT NOT NULL DEFAULT '',
  hook TEXT NOT NULL DEFAULT '',
  bait TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  hook_size TEXT,
  hooklength_cm REAL,
  line_lb REAL,
  hooklength_lb REAL,
  feeder_g REAL,
  float_g REAL,
  pole_m REAL,
  created_at TEXT NOT NULL DEFAULT '',
  updated_at_ms INTEGER NOT NULL,
  deleted_at TEXT,
  PRIMARY KEY (user_id, id)
);

CREATE INDEX IF NOT EXISTS idx_rigs_user_updated_id
  ON rigs(user_id, updated_at_ms, id);

CREATE TABLE IF NOT EXISTS rig_media (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  rig_id TEXT NOT NULL DEFAULT '',
  basename TEXT NOT NULL DEFAULT '',
  position INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT '',
  updated_at_ms INTEGER NOT NULL,
  deleted_at TEXT,
  PRIMARY KEY (user_id, id)
);

CREATE INDEX IF NOT EXISTS idx_rig_media_user_updated_id
  ON rig_media(user_id, updated_at_ms, id);

CREATE INDEX IF NOT EXISTS idx_rig_media_user_basename
  ON rig_media(user_id, basename);
