import { beforeEach, describe, expect, test } from 'vitest';
import type { Db } from '@tightlog/worker-utils/services/libsql';
import { SYNC_ROW_FIELDS, digestOf } from '../src/http';
import { SyncRepo } from '../src/repo';
import { catchRow } from './__fixtures__/catchRow.fixture';
import { migratedDb } from './sqlite-db';

const KEY = 'a'.repeat(64);
const OTHER_KEY = 'b'.repeat(64);

let db: Db;
let repo: SyncRepo;

beforeEach(async () => {
  ({ db } = await migratedDb());
  repo = new SyncRepo(db);
});

describe('tableDigests', () => {
  test('an unknown key digests to zeros for every table', async () => {
    const digests = await repo.tableDigests(KEY);

    expect(Object.keys(digests).sort()).toEqual(
      Object.keys(SYNC_ROW_FIELDS).sort(),
    );

    for (const digest of Object.values(digests)) {
      expect(digest).toEqual({ count: 0, hash: 0 });
    }
  });

  test('the sql digest equals digestOf over the same real-size stamps', async () => {
    const stamps = [1_765_000_000_000, 1_765_000_000_001, 1_799_999_999_999];
    await repo.upsertRows(
      'catches',
      KEY,
      stamps.map((stamp, index) => catchRow(`c${index}`, stamp)),
    );

    const digests = await repo.tableDigests(KEY);

    expect(digests.catches).toEqual(digestOf(stamps));

    expect(digests.catches.hash).not.toEqual(
      stamps.reduce((sum, stamp) => sum + stamp, 0),
    );
  });

  test('a soft-deleted row leaves the digest', async () => {
    await repo.upsertRows('catches', KEY, [catchRow('c1', 1000)]);
    await repo.upsertRows('catches', KEY, [
      catchRow('c1', 2000, { deletedAt: '2026-08-19T06:00:00.000Z' }),
    ]);

    const digests = await repo.tableDigests(KEY);

    expect(digests.catches).toEqual({ count: 0, hash: 0 });
  });

  test('another user does not leak into the digest', async () => {
    await repo.upsertRows('catches', KEY, [catchRow('c1', 1000)]);
    await repo.upsertRows('catches', OTHER_KEY, [catchRow('c2', 9000)]);

    const digests = await repo.tableDigests(KEY);

    expect(digests.catches).toEqual({ count: 1, hash: 1000 });
  });
});
