export const ATTEST_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS attest_keys (
  key_id TEXT PRIMARY KEY,
  public_key TEXT NOT NULL,
  bundle_id TEXT NOT NULL,
  counter INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
)`,
  `CREATE TABLE IF NOT EXISTS attest_challenges (
  challenge TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL
)`,
  `CREATE INDEX IF NOT EXISTS idx_attest_challenges_created_at
  ON attest_challenges (created_at)`,
  `CREATE TABLE IF NOT EXISTS play_integrity_seen (
  token_hash TEXT PRIMARY KEY,
  seen_at INTEGER NOT NULL
)`,
  `CREATE INDEX IF NOT EXISTS idx_play_integrity_seen_at
  ON play_integrity_seen (seen_at)`,
] as const;

export const ATTEST_TABLES = [
  'attest_keys',
  'attest_challenges',
  'play_integrity_seen',
] as const;
