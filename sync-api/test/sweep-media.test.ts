import type { Client } from '@libsql/client';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { mediaKey, UNREFERENCED_MEDIA_TTL_MS } from '../src/media/keys';
import { DAY_MS, dashedDay } from '@tightlog/common/day-key';
import { syncRepositories } from './__fixtures__/syncRepositories.fixture';
import type { SyncRepositories } from './__fixtures__/syncRepositories.fixture';
import { collectOrphanedMedia } from '../src/rows/orphaned-media';
import { sweepUnreferencedMedia } from '../src/jobs/media-sweep';
import { sanitizeRow } from '../src/rows/tables';
import type { MediaTableName } from '../src/rows/tables';
import { fakeR2 } from '@tightlog/worker-utils/testing';
import { syncDb } from './__fixtures__/syncRequest.fixture';

const NOW = Date.parse('2026-11-19T12:00:00.000Z');
const OLD = new Date(NOW - UNREFERENCED_MEDIA_TTL_MS - 1000).toISOString();
const RECENT = new Date(NOW - 1000).toISOString();
const KEY_HASH = 'k'.repeat(64);

let client: Client;
let repo: SyncRepositories;
let userId: string;

afterEach(() => {
  vi.restoreAllMocks();
});

beforeEach(async () => {
  const migrated = await syncDb();
  client = migrated.client;
  repo = syncRepositories(migrated.db);
  userId = await repo.identities.ensureUserId(KEY_HASH);
});

async function addObject(basename: string, createdAt: string): Promise<void> {
  await client.execute({
    sql: `INSERT INTO media_objects (user_id, basename, bytes, created_at)
          VALUES (?, ?, 10, ?)`,
    args: [userId, basename, createdAt],
  });
}

async function addReference(basename: string): Promise<void> {
  await client.execute({
    sql: `INSERT INTO catch_media (user_id, id, catch_id, basename, updated_at_ms)
          VALUES (?, ?, 'c1', ?, 1)`,
    args: [userId, `m-${basename}`, basename],
  });
}

async function addRigReference(basename: string): Promise<void> {
  await client.execute({
    sql: `INSERT INTO rig_media (user_id, id, rig_id, basename, updated_at_ms)
          VALUES (?, ?, 'r1', ?, 1)`,
    args: [userId, `rm-${basename}`, basename],
  });
}

async function remainingBasenames(): Promise<string[]> {
  const result = await client.execute(
    'SELECT basename FROM media_objects ORDER BY basename',
  );
  return result.rows.map(row => row['basename'] as string);
}

describe('sweepUnreferencedMedia', () => {
  test('deletes only old objects that no catch_media row names', async () => {
    await addObject('old-orphan.jpg', OLD);
    await addObject('old-used.jpg', OLD);
    await addObject('new-orphan.jpg', RECENT);
    await addReference('old-used.jpg');
    const store = fakeR2();

    expect(
      await sweepUnreferencedMedia(
        repo.mediaObjects,
        repo.uploadBudget,
        store,
        NOW,
      ),
    ).toBe(1);

    expect(await remainingBasenames()).toEqual([
      'new-orphan.jpg',
      'old-used.jpg',
    ]);

    expect(store.deleted).toEqual([mediaKey(userId, 'old-orphan.jpg')]);
  });

  test('keeps an old object that only a rig_media row names', async () => {
    await addObject('old-rig.jpg', OLD);
    await addRigReference('old-rig.jpg');
    const store = fakeR2();

    expect(
      await sweepUnreferencedMedia(
        repo.mediaObjects,
        repo.uploadBudget,
        store,
        NOW,
      ),
    ).toBe(0);

    expect(await remainingBasenames()).toEqual(['old-rig.jpg']);
  });

  test('R2 down', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    await addObject('old-orphan.jpg', OLD);
    const before = await client.execute('SELECT * FROM media_objects');

    expect(
      await sweepUnreferencedMedia(
        repo.mediaObjects,
        repo.uploadBudget,
        fakeR2(undefined, { failDelete: true }),
        NOW,
      ),
    ).toBe(0);
    const after = await client.execute('SELECT * FROM media_objects');
    expect(after.rows).toEqual(before.rows);

    expect(logged.mock.calls.map(([line]) => String(line))).toEqual([
      JSON.stringify({
        level: 'error',
        event: 'media-sweep',
        error: 'r2 unavailable',
      }),
    ]);
  });

  test('no bucket still prunes the upload budget', async () => {
    await addObject('old-orphan.jpg', OLD);
    await repo.uploadBudget.reserveUploadBudget(
      dashedDay(NOW - 2 * DAY_MS),
      'ip',
      1,
      10,
    );

    expect(
      await sweepUnreferencedMedia(
        repo.mediaObjects,
        repo.uploadBudget,
        undefined,
        NOW,
      ),
    ).toBe(0);

    expect(await remainingBasenames()).toEqual(['old-orphan.jpg']);
    const budget = await client.execute('SELECT day FROM media_upload_budget');
    expect(budget.rows).toEqual([]);
  });

  test('prunes upload budget rows from before yesterday', async () => {
    const day = DAY_MS;
    for (const offset of [0, 1, 2]) {
      await repo.uploadBudget.reserveUploadBudget(
        dashedDay(NOW - offset * day),
        'ip',
        1,
        10,
      );
    }

    await sweepUnreferencedMedia(
      repo.mediaObjects,
      repo.uploadBudget,
      fakeR2(),
      NOW,
    );

    const result = await client.execute(
      'SELECT day FROM media_upload_budget ORDER BY day',
    );
    expect(result.rows.map(row => row['day'] as string)).toEqual([
      dashedDay(NOW - day),
      dashedDay(NOW),
    ]);
  });
});

describe('collectOrphanedMedia', () => {
  function photo(
    table: MediaTableName,
    basename: string,
    deletedAt: string | null,
  ) {
    const row = sanitizeRow(
      table,
      {
        id: `photo-${basename}`,
        updatedAt: NOW,
        deletedAt,
        catchId: 'c1',
        rigId: 'r1',
        basename,
        position: 0,
      },
      NOW,
    );
    if (!row) {
      throw new Error('the photo did not sanitize');
    }

    return row;
  }

  test('a deleted rig photo that no live catch or rig row names', async () => {
    await addObject('rig-only.jpg', RECENT);
    const store = fakeR2();

    await collectOrphanedMedia(
      repo.identities,
      repo.mediaObjects,
      store,
      KEY_HASH,
      'rig_media',
      [photo('rig_media', 'rig-only.jpg', RECENT)],
    );

    expect(store.deleted).toEqual([mediaKey(userId, 'rig-only.jpg')]);

    expect(await remainingBasenames()).toEqual([]);
  });

  test('a deleted rig photo that a catch still shows', async () => {
    await addObject('shared.jpg', RECENT);
    await addReference('shared.jpg');
    const store = fakeR2();

    await collectOrphanedMedia(
      repo.identities,
      repo.mediaObjects,
      store,
      KEY_HASH,
      'rig_media',
      [photo('rig_media', 'shared.jpg', RECENT)],
    );

    expect(store.deleted).toEqual([]);

    expect(await remainingBasenames()).toEqual(['shared.jpg']);
  });

  test('a deleted catch photo that a rig still shows', async () => {
    await addObject('shared.jpg', RECENT);
    await addRigReference('shared.jpg');
    const store = fakeR2();

    await collectOrphanedMedia(
      repo.identities,
      repo.mediaObjects,
      store,
      KEY_HASH,
      'catch_media',
      [photo('catch_media', 'shared.jpg', RECENT)],
    );

    expect(store.deleted).toEqual([]);

    expect(await remainingBasenames()).toEqual(['shared.jpg']);
  });

  test('a rig photo that is not deleted', async () => {
    await addObject('live.jpg', RECENT);
    const store = fakeR2();

    await collectOrphanedMedia(
      repo.identities,
      repo.mediaObjects,
      store,
      KEY_HASH,
      'rig_media',
      [photo('rig_media', 'live.jpg', null)],
    );

    expect(store.deleted).toEqual([]);

    expect(await remainingBasenames()).toEqual(['live.jpg']);
  });

  test('R2 down still drops the object row and logs the failure', async () => {
    await addObject('rig-only.jpg', RECENT);
    const store = fakeR2({}, { failDelete: true });
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});

    await collectOrphanedMedia(
      repo.identities,
      repo.mediaObjects,
      store,
      KEY_HASH,
      'rig_media',
      [photo('rig_media', 'rig-only.jpg', RECENT)],
    );

    expect(await remainingBasenames()).toEqual([]);

    expect(logged.mock.calls.map(([line]) => String(line))).toEqual([
      JSON.stringify({
        level: 'error',
        event: 'media-delete',
        error: 'r2 unavailable',
      }),
    ]);
  });

  test('a key with no logbook', async () => {
    await addObject('rig-only.jpg', RECENT);
    const store = fakeR2();

    await collectOrphanedMedia(
      repo.identities,
      repo.mediaObjects,
      store,
      'u'.repeat(64),
      'rig_media',
      [photo('rig_media', 'rig-only.jpg', RECENT)],
    );

    expect(store.deleted).toEqual([]);

    expect(await remainingBasenames()).toEqual(['rig-only.jpg']);
  });
});
