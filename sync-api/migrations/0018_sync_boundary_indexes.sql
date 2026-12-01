CREATE INDEX IF NOT EXISTS idx_catches_user_updated_id
  ON catches(user_id, updated_at_ms, id);

DROP INDEX IF EXISTS idx_catches_user_updated;

CREATE INDEX IF NOT EXISTS idx_spots_user_updated_id
  ON spots(user_id, updated_at_ms, id);

DROP INDEX IF EXISTS idx_spots_user_updated;

CREATE INDEX IF NOT EXISTS idx_sessions_user_updated_id
  ON sessions(user_id, updated_at_ms, id);

DROP INDEX IF EXISTS idx_sessions_user_updated;

CREATE INDEX IF NOT EXISTS idx_catch_media_user_updated_id
  ON catch_media(user_id, updated_at_ms, id);

DROP INDEX IF EXISTS idx_catch_media_user_updated;
