import { beforeEach, describe, expect, test } from 'vitest';
import type { Db } from '@tightlog/worker-utils/sql';
import { SYNC_TABLE_NAMES, digestOf } from '../src/http';
import { syncRepositories } from './__fixtures__/syncRepositories.fixture';
import type { SyncRepositories } from './__fixtures__/syncRepositories.fixture';
import { catchRow } from './__fixtures__/catchRow.fixture';
import { syncDb } from './__fixtures__/syncRequest.fixture';

const KEY = 'a'.repeat(64);
const OTHER_KEY = 'b'.repeat(64);

let db: Db;
let repo: SyncRepositories;

beforeEach(async () => {
  ({ db } = await syncDb());
  repo = syncRepositories(db);
});

describe('tableDigests', () => {
  test('an unknown key digests to zeros for every table', async () => {
    expect(await repo.syncRows.tableDigests(KEY)).toEqual(
      Object.fromEntries(
        SYNC_TABLE_NAMES.map(table => [table, { count: 0, hash: 0 }]),
      ),
    );
  });

  test('the sql digest equals digestOf over the same real-size stamps', async () => {
    const stamps = [1_765_000_000_000, 1_765_000_000_001, 1_799_999_999_999];
    await repo.upsertRows(
      'catches',
      KEY,
      stamps.map((stamp, index) => catchRow(`c${index}`, stamp)),
    );

    const digests = await repo.syncRows.tableDigests(KEY);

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

    const digests = await repo.syncRows.tableDigests(KEY);

    expect(digests.catches).toEqual({ count: 0, hash: 0 });
  });

  test('another user does not leak into the digest', async () => {
    await repo.upsertRows('catches', KEY, [catchRow('c1', 1000)]);
    await repo.upsertRows('catches', OTHER_KEY, [catchRow('c2', 9000)]);

    const digests = await repo.syncRows.tableDigests(KEY);

    expect(digests.catches).toEqual({ count: 1, hash: 1000 });
  });
});
