import type { Client } from '@libsql/client';
import { beforeEach, describe, expect, test } from 'vitest';
import type { Db } from '@tightlog/worker-utils/sql';
import type { RecoveryNotice } from '../src/http';
import { syncRepositories } from './__fixtures__/syncRepositories.fixture';
import type { SyncRepositories } from './__fixtures__/syncRepositories.fixture';
import type { SyncUser } from '../src/repositories/interfaces/identity-repository';
import {
  ISO_INSTANT,
  stringLike,
  syncDb,
  UUID,
} from './__fixtures__/syncRequest.fixture';

const OLD_KEY = 'a'.repeat(64);
const NEW_KEY = 'b'.repeat(64);

let client: Client;
let db: Db;
let repo: SyncRepositories;

beforeEach(async () => {
  ({ client, db } = await syncDb());
  repo = syncRepositories(db);
});

async function escrowOf(
  userId: string,
): Promise<{ keyEscrow: unknown; updatedAt: unknown }> {
  const { rows } = await client.execute({
    sql: 'SELECT key_escrow, key_escrow_updated_at FROM users WHERE id = ?',
    args: [userId],
  });
  return {
    keyEscrow: rows[0]?.['key_escrow'],
    updatedAt: rows[0]?.['key_escrow_updated_at'],
  };
}

async function idsInTable(): Promise<string[]> {
  const res = await client.execute('SELECT id FROM users ORDER BY id');
  return res.rows.map(row => row[0] as string);
}

describe('getOrCreateUser', () => {
  test('creates one row and returns it again for the same key', async () => {
    const first = await repo.identities.getOrCreateUser(OLD_KEY);
    const second = await repo.identities.getOrCreateUser(OLD_KEY);

    expect(second).toEqual<SyncUser>({
      id: stringLike(UUID),
      keyHash: OLD_KEY,
      clerkUserId: null,
      revenueCatAppUserId: null,
      email: null,
      accountName: null,
      anglerName: null,
      createdAt: stringLike(ISO_INSTANT),
      lastSyncedAt: null,
      keyEscrow: null,
    });

    expect(second).toEqual(first);

    expect(await idsInTable()).toEqual([first.id]);
  });

  test('does not name the row after the key that created it', async () => {
    const user = await repo.identities.getOrCreateUser(OLD_KEY);

    expect(user.id).not.toBe(OLD_KEY);
  });

  test('a device returning with a re-keyed-away key still gets served', async () => {
    const original = await repo.identities.getOrCreateUser(OLD_KEY);

    const placeholder = await repo.identities.getOrCreateUser(NEW_KEY);
    await repo.identities.rekeyUser(original, NEW_KEY, placeholder.id);
    expect(await idsInTable()).toHaveLength(1);

    const returning = await repo.identities.getOrCreateUser(OLD_KEY);

    expect(returning.id).not.toBe(original.id);

    expect(returning.keyHash).toBe(OLD_KEY);

    expect(await idsInTable()).toHaveLength(2);
  });

  test('the adopted identity keeps its id, so its media stays reachable', async () => {
    const original = await repo.identities.getOrCreateUser(OLD_KEY);
    const placeholder = await repo.identities.getOrCreateUser(NEW_KEY);
    await repo.identities.rekeyUser(original, NEW_KEY, placeholder.id);

    const adopted = await repo.identities.getOrCreateUser(NEW_KEY);
    expect(adopted.id).toBe(original.id);
  });
});

describe('setKeyEscrow', () => {
  test('stores a ciphertext and stamps when it was written', async () => {
    const user = await repo.identities.getOrCreateUser(OLD_KEY);

    await repo.keyEscrow.setKeyEscrow(user.id, 'iv.ciphertext');

    expect(await escrowOf(user.id)).toEqual({
      keyEscrow: 'iv.ciphertext',
      updatedAt: stringLike(ISO_INSTANT),
    });
  });

  test('clearing with null wipes both the ciphertext and the timestamp', async () => {
    const user = await repo.identities.getOrCreateUser(OLD_KEY);
    await repo.keyEscrow.setKeyEscrow(user.id, 'iv.ciphertext');

    await repo.keyEscrow.setKeyEscrow(user.id, null);

    expect(await escrowOf(user.id)).toEqual({
      keyEscrow: null,
      updatedAt: null,
    });
  });
});

describe('recovery notices', () => {
  test('an unread notice is returned, and disappears once acked', async () => {
    const user = await repo.identities.getOrCreateUser(OLD_KEY);
    await client.execute({
      sql: 'INSERT INTO recovery_notices (id, user_id, kind) VALUES (?, ?, ?)',
      args: ['notice-1', user.id, 'account_relinked'],
    });

    expect(
      await repo.recoveryNotices.listUnreadRecoveryNotices(OLD_KEY),
    ).toEqual([
      {
        id: 'notice-1',
        kind: 'account_relinked',
        createdAt: stringLike(ISO_INSTANT),
      },
    ]);
    await repo.recoveryNotices.markRecoveryNoticesRead(OLD_KEY, ['notice-1']);
    expect(
      await repo.recoveryNotices.listUnreadRecoveryNotices(OLD_KEY),
    ).toEqual([]);
  });

  test('skips a notice whose kind this Worker does not know', async () => {
    const user = await repo.identities.getOrCreateUser(OLD_KEY);
    await client.execute({
      sql: 'INSERT INTO recovery_notices (id, user_id, kind, created_at) VALUES (?, ?, ?, ?)',
      args: ['notice-1', user.id, 'account_merged', '2026-07-01T06:00:00.000Z'],
    });
    await client.execute({
      sql: 'INSERT INTO recovery_notices (id, user_id, kind, created_at) VALUES (?, ?, ?, ?)',
      args: [
        'notice-2',
        user.id,
        'account_relinked',
        '2026-07-01T07:00:00.000Z',
      ],
    });

    expect(
      await repo.recoveryNotices.listUnreadRecoveryNotices(OLD_KEY),
    ).toEqual<RecoveryNotice[]>([
      {
        id: 'notice-2',
        kind: 'account_relinked',
        createdAt: '2026-07-01T07:00:00.000Z',
      },
    ]);
  });

  test('an unknown key has no notices, and acking with it changes nothing', async () => {
    const user = await repo.identities.getOrCreateUser(OLD_KEY);
    await client.execute({
      sql: 'INSERT INTO recovery_notices (id, user_id, kind) VALUES (?, ?, ?)',
      args: ['notice-1', user.id, 'account_relinked'],
    });

    expect(
      await repo.recoveryNotices.listUnreadRecoveryNotices(NEW_KEY),
    ).toEqual([]);
    await repo.recoveryNotices.markRecoveryNoticesRead(NEW_KEY, ['notice-1']);

    expect(
      await repo.recoveryNotices.listUnreadRecoveryNotices(OLD_KEY),
    ).toHaveLength(1);
  });

  test('caps how many ids one ack can bind', async () => {
    const user = await repo.identities.getOrCreateUser(OLD_KEY);
    const ids = Array.from({ length: 250 }, (_, i) => `notice-${i}`);
    await client.batch(
      ids.map(id => ({
        sql: 'INSERT INTO recovery_notices (id, user_id, kind) VALUES (?, ?, ?)',
        args: [id, user.id, 'account_relinked'],
      })),
      'write',
    );

    await repo.recoveryNotices.markRecoveryNoticesRead(OLD_KEY, ids);

    expect(
      await repo.recoveryNotices.listUnreadRecoveryNotices(OLD_KEY),
    ).toHaveLength(50);
  });

  test("acking does not touch another user's notice", async () => {
    await repo.identities.getOrCreateUser(OLD_KEY);
    const other = await repo.identities.getOrCreateUser(NEW_KEY);
    await client.execute({
      sql: 'INSERT INTO recovery_notices (id, user_id, kind) VALUES (?, ?, ?)',
      args: ['notice-1', other.id, 'account_relinked'],
    });

    await repo.recoveryNotices.markRecoveryNoticesRead(OLD_KEY, ['notice-1']);

    expect(
      await repo.recoveryNotices.listUnreadRecoveryNotices(NEW_KEY),
    ).toHaveLength(1);
  });
});
