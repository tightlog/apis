import type { Db, Statement } from '@tightlog/worker-utils/sql';
import { SYNC_ROW_FIELDS } from '../http';
import type { IdentitySummary } from '../http';
import type {
  DeviceMeta,
  IdentityRepository,
  Registration,
  SyncUser,
  UserMeta,
} from './interfaces/identity-repository';

const USER_HAS_DATA_SQL = [...Object.keys(SYNC_ROW_FIELDS), 'media_objects']
  .map(table => `EXISTS (SELECT 1 FROM ${table} WHERE user_id = ?1)`)
  .join(' + ');

interface UserRow {
  id: string;
  key_hash: string;
  clerk_user_id: string | null;
  revenuecat_app_user_id: string | null;
  email: string | null;
  account_name: string | null;
  angler_name: string | null;
  created_at: string;
  last_synced_at: string | null;
  key_escrow: string | null;
}

function userFromRow(row: UserRow): SyncUser {
  return {
    id: row.id,
    keyHash: row.key_hash,
    clerkUserId: row.clerk_user_id,
    revenueCatAppUserId: row.revenuecat_app_user_id,
    email: row.email,
    accountName: row.account_name,
    anglerName: row.angler_name,
    createdAt: row.created_at,
    lastSyncedAt: row.last_synced_at,
    keyEscrow: row.key_escrow,
  };
}

function insertUserIfMissing(keyHash: string): Statement {
  return {
    sql: `INSERT INTO users (id, key_hash) VALUES (?, ?)
         ON CONFLICT (key_hash) DO NOTHING`,
    args: [crypto.randomUUID(), keyHash],
  };
}

function updateUserMeta(userId: string, meta: UserMeta): Statement {
  return {
    sql: `UPDATE users SET
           angler_name = COALESCE(?, angler_name),
           clerk_user_id = COALESCE(?, clerk_user_id),
           email = COALESCE(?, email),
           account_name = COALESCE(?, account_name)
         WHERE id = ?`,
    args: [
      meta.anglerName ?? null,
      meta.clerkUserId ?? null,
      meta.email ?? null,
      meta.accountName ?? null,
      userId,
    ],
  };
}

function upsertDevice(userId: string, device: DeviceMeta): Statement {
  return {
    sql: `INSERT INTO devices
           (user_id, device_id, platform, model, os_name, os_version, app_version, last_seen_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
         ON CONFLICT (user_id, device_id) DO UPDATE SET
           platform = excluded.platform,
           model = excluded.model,
           os_name = excluded.os_name,
           os_version = excluded.os_version,
           app_version = excluded.app_version,
           last_seen_at = excluded.last_seen_at`,
    args: [
      userId,
      device.deviceId,
      device.platform,
      device.model,
      device.osName,
      device.osVersion,
      device.appVersion,
    ],
  };
}

function claimRevenueCatId(userId: string, appUserId: string): Statement {
  return {
    sql: `UPDATE users SET revenuecat_app_user_id = ?1
         WHERE id = ?2
           AND revenuecat_app_user_id IS NULL
           AND NOT EXISTS (
             SELECT 1 FROM users WHERE revenuecat_app_user_id = ?1
           )`,
    args: [appUserId, userId],
  };
}

export class TursoIdentityRepository implements IdentityRepository {
  private readonly db: Db;

  constructor(db: Db) {
    this.db = db;
  }

  async getOrCreateUser(keyHash: string): Promise<SyncUser> {
    const existing = await this.db.first<UserRow>(
      'SELECT * FROM users WHERE key_hash = ?',
      [keyHash],
    );

    if (existing) {
      return userFromRow(existing);
    }

    const created =
      (
        await this.db.exec<UserRow>(
          `INSERT INTO users (id, key_hash) VALUES (?, ?)
         ON CONFLICT (key_hash) DO UPDATE SET key_hash = excluded.key_hash
         RETURNING *`,
          [crypto.randomUUID(), keyHash],
        )
      ).rows[0] ?? null;

    if (!created) {
      throw new Error('user upsert returned no row');
    }

    return userFromRow(created);
  }

  async getUserId(keyHash: string): Promise<string | null> {
    const row = await this.db.first<{ id: string }>(
      'SELECT id FROM users WHERE key_hash = ?',
      [keyHash],
    );
    return row?.id ?? null;
  }

  async ensureUserId(keyHash: string): Promise<string> {
    const existing = await this.getUserId(keyHash);
    if (existing) {
      return existing;
    }

    const statement = insertUserIfMissing(keyHash);
    await this.db.exec(statement.sql, statement.args);
    const created = await this.getUserId(keyHash);
    if (!created) {
      throw new Error('user insert returned no id');
    }

    return created;
  }

  async getIdentitySummary(keyHash: string): Promise<IdentitySummary> {
    const row = await this.db.first<{ n: number }>(
      `SELECT (SELECT COUNT(*) FROM catches
                 WHERE user_id = users.id AND deleted_at IS NULL) AS n
         FROM users WHERE key_hash = ?`,
      [keyHash],
    );
    return row ? { known: true, catches: row.n } : { known: false, catches: 0 };
  }

  async getUserByClerkId(clerkUserId: string): Promise<SyncUser | null> {
    const row = await this.db.first<UserRow>(
      'SELECT * FROM users WHERE clerk_user_id = ?',
      [clerkUserId],
    );

    return row ? userFromRow(row) : null;
  }

  async getUserByRevenueCatId(appUserId: string): Promise<SyncUser | null> {
    const row = await this.db.first<UserRow>(
      'SELECT * FROM users WHERE revenuecat_app_user_id = ?',
      [appUserId],
    );
    return row ? userFromRow(row) : null;
  }

  async userHasData(userId: string): Promise<boolean> {
    const row = await this.db.first<{ n: number }>(
      `SELECT ${USER_HAS_DATA_SQL} AS n`,
      [userId],
    );
    return (row?.n ?? 0) > 0;
  }

  async claimRevenueCatId(userId: string, appUserId: string): Promise<void> {
    const statement = claimRevenueCatId(userId, appUserId);
    await this.db.exec(statement.sql, statement.args);
  }

  async register(
    userId: string,
    { meta, revenueCatAppUserId, device }: Registration,
  ): Promise<void> {
    const statements = [updateUserMeta(userId, meta)];
    if (revenueCatAppUserId !== null) {
      statements.push(claimRevenueCatId(userId, revenueCatAppUserId));
    }

    if (device !== null) {
      statements.push(upsertDevice(userId, device));
    }

    await this.db.batch(statements);
  }

  async rekeyUser(
    user: SyncUser,
    newKeyHash: string,
    placeholderUserId: string | null,
  ): Promise<void> {
    const statements = [];
    if (placeholderUserId !== null && placeholderUserId !== user.id) {
      statements.push({
        sql: 'DELETE FROM users WHERE id = ?',
        args: [placeholderUserId],
      });
    }

    statements.push(
      {
        sql: `INSERT INTO recovery_notices (id, user_id, kind, key_hash)
           VALUES (?, ?, 'account_relinked', ?)`,
        args: [crypto.randomUUID(), user.id, user.keyHash],
      },
      {
        sql: `UPDATE users SET
             key_hash = ?,
             key_escrow = NULL,
             key_escrow_updated_at = NULL
           WHERE id = ?`,
        args: [newKeyHash, user.id],
      },
    );

    await this.db.batch(statements);
  }
}
