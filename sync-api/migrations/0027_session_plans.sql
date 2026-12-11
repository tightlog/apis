CREATE TABLE IF NOT EXISTS session_plans (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  plan_date TEXT NOT NULL DEFAULT '',
  spot_id TEXT,
  peg_id TEXT,
  window_start TEXT,
  window_end TEXT,
  method TEXT NOT NULL DEFAULT '',
  bait TEXT NOT NULL DEFAULT '',
  rig_id TEXT,
  try_key TEXT NOT NULL DEFAULT '',
  try_params TEXT NOT NULL DEFAULT '',
  rate_low REAL,
  rate_high REAL,
  basis_json TEXT NOT NULL DEFAULT '',
  session_id TEXT,
  verdict_json TEXT,
  scored_at TEXT,
  created_at TEXT NOT NULL DEFAULT '',
  updated_at_ms INTEGER NOT NULL,
  deleted_at TEXT,
  PRIMARY KEY (user_id, id)
);

CREATE INDEX IF NOT EXISTS idx_session_plans_user_updated_id
  ON session_plans(user_id, updated_at_ms, id);
