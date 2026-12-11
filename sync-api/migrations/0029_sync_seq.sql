CREATE TABLE IF NOT EXISTS sync_seq (
  table_name TEXT PRIMARY KEY,
  seq INTEGER NOT NULL
);

ALTER TABLE spots ADD COLUMN server_seq INTEGER NOT NULL DEFAULT 0;
UPDATE spots SET server_seq = rowid;
CREATE INDEX IF NOT EXISTS idx_spots_user_seq ON spots(user_id, server_seq);
INSERT INTO sync_seq (table_name, seq)
  SELECT 'spots', COALESCE(MAX(server_seq), 0) FROM spots;

ALTER TABLE sessions ADD COLUMN server_seq INTEGER NOT NULL DEFAULT 0;
UPDATE sessions SET server_seq = rowid;
CREATE INDEX IF NOT EXISTS idx_sessions_user_seq ON sessions(user_id, server_seq);
INSERT INTO sync_seq (table_name, seq)
  SELECT 'sessions', COALESCE(MAX(server_seq), 0) FROM sessions;

ALTER TABLE catches ADD COLUMN server_seq INTEGER NOT NULL DEFAULT 0;
UPDATE catches SET server_seq = rowid;
CREATE INDEX IF NOT EXISTS idx_catches_user_seq ON catches(user_id, server_seq);
INSERT INTO sync_seq (table_name, seq)
  SELECT 'catches', COALESCE(MAX(server_seq), 0) FROM catches;

ALTER TABLE catch_media ADD COLUMN server_seq INTEGER NOT NULL DEFAULT 0;
UPDATE catch_media SET server_seq = rowid;
CREATE INDEX IF NOT EXISTS idx_catch_media_user_seq ON catch_media(user_id, server_seq);
INSERT INTO sync_seq (table_name, seq)
  SELECT 'catch_media', COALESCE(MAX(server_seq), 0) FROM catch_media;

ALTER TABLE session_events ADD COLUMN server_seq INTEGER NOT NULL DEFAULT 0;
UPDATE session_events SET server_seq = rowid;
CREATE INDEX IF NOT EXISTS idx_session_events_user_seq ON session_events(user_id, server_seq);
INSERT INTO sync_seq (table_name, seq)
  SELECT 'session_events', COALESCE(MAX(server_seq), 0) FROM session_events;

ALTER TABLE pegs ADD COLUMN server_seq INTEGER NOT NULL DEFAULT 0;
UPDATE pegs SET server_seq = rowid;
CREATE INDEX IF NOT EXISTS idx_pegs_user_seq ON pegs(user_id, server_seq);
INSERT INTO sync_seq (table_name, seq)
  SELECT 'pegs', COALESCE(MAX(server_seq), 0) FROM pegs;

ALTER TABLE rigs ADD COLUMN server_seq INTEGER NOT NULL DEFAULT 0;
UPDATE rigs SET server_seq = rowid;
CREATE INDEX IF NOT EXISTS idx_rigs_user_seq ON rigs(user_id, server_seq);
INSERT INTO sync_seq (table_name, seq)
  SELECT 'rigs', COALESCE(MAX(server_seq), 0) FROM rigs;

ALTER TABLE rig_media ADD COLUMN server_seq INTEGER NOT NULL DEFAULT 0;
UPDATE rig_media SET server_seq = rowid;
CREATE INDEX IF NOT EXISTS idx_rig_media_user_seq ON rig_media(user_id, server_seq);
INSERT INTO sync_seq (table_name, seq)
  SELECT 'rig_media', COALESCE(MAX(server_seq), 0) FROM rig_media;

ALTER TABLE session_plans ADD COLUMN server_seq INTEGER NOT NULL DEFAULT 0;
UPDATE session_plans SET server_seq = rowid;
CREATE INDEX IF NOT EXISTS idx_session_plans_user_seq ON session_plans(user_id, server_seq);
INSERT INTO sync_seq (table_name, seq)
  SELECT 'session_plans', COALESCE(MAX(server_seq), 0) FROM session_plans;
