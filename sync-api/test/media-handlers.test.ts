import type { Client } from '@libsql/client';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import {
  mediaQuotaExceeded,
  SYNC_MEDIA_QUOTA_BYTES,
  SYNC_MEDIA_QUOTA_OBJECTS,
  SYNC_MEDIA_STATUS_MAX_NAMES,
} from '../src/http';
import { sha256HexOfText } from '@tightlog/common/encoding';
import type {
  MediaPutResponse,
  MediaStatusResponse,
  MediaUsage,
} from '../src/http';
import type { Db } from '@tightlog/worker-utils/sql';
import { MAX_IP_DAILY_UPLOAD_BYTES } from '../src/media/keys';
import { dashedDay } from '@tightlog/common/day-key';
import { syncRepositories } from './__fixtures__/syncRepositories.fixture';
import type { SyncRepositories } from './__fixtures__/syncRepositories.fixture';
import { fakeR2 } from '@tightlog/worker-utils/testing';
import type { FakeR2 } from '@tightlog/worker-utils/testing';
import {
  callSync,
  jsonRequest,
  keyHashOf,
  syncKey,
  syncRequest,
  syncEnv,
  syncDb,
} from './__fixtures__/syncRequest.fixture';

const holder = vi.hoisted(() => ({ db: null as Db | null }));

vi.mock('@tightlog/worker-utils/sql', async importOriginal => ({
  ...(await importOriginal<object>()),
  libsqlDb: () => holder.db,
}));

const KEY = syncKey('1');
const OTHER_KEY = syncKey('2');
const IP = '203.0.113.7';
const BODY = new TextEncoder().encode('photo bytes');
const QUOTA_FILLER_BASENAME = `${'f'.repeat(64)}.jpg`;
const MISSING_BASENAME = `${'2'.repeat(64)}.jpg`;

let client: Client;
let repo: SyncRepositories;
let store: FakeR2;
let basename: string;

beforeEach(async () => {
  const migrated = await syncDb();
  client = migrated.client;
  holder.db = migrated.db;
  repo = syncRepositories(migrated.db);
  store = fakeR2();
  basename = `${await keyHashOf(new TextDecoder().decode(BODY))}.jpg`;
});

afterEach(() => {
  vi.restoreAllMocks();
});

async function userIdOf(key: string): Promise<string | null> {
  return repo.identities.getUserId(await keyHashOf(key));
}

function put(key: string): Request {
  return syncRequest(`/v1/sync/media/${basename}`, {
    key,
    method: 'PUT',
    body: BODY,
    headers: {
      'content-length': String(BODY.byteLength),
      'cf-connecting-ip': IP,
    },
  });
}

async function status(key: string, names: string[]): Promise<unknown> {
  const response = await callSync(
    jsonRequest('/v1/sync/media/status', key, { names }),
    syncEnv({ MEDIA: store }),
  );
  return response.json();
}

async function userCount(): Promise<number> {
  const result = await client.execute('SELECT COUNT(*) FROM users');
  return Number(result.rows[0]?.[0] ?? 0);
}

async function fillQuota(key: string, bytes: number): Promise<void> {
  const userId = await repo.identities.ensureUserId(await keyHashOf(key));
  await repo.mediaObjects.upsertMediaObject(userId, {
    basename: QUOTA_FILLER_BASENAME,
    bytes,
    contentType: 'image/jpeg',
  });
}

async function fillDailyBudget(spare: number): Promise<void> {
  await repo.uploadBudget.reserveUploadBudget(
    dashedDay(Date.now()),
    await sha256HexOfText(IP),
    MAX_IP_DAILY_UPLOAD_BYTES - spare,
    MAX_IP_DAILY_UPLOAD_BYTES,
  );
}

describe('PUT /v1/sync/media/:basename', () => {
  test('200: a new object', async () => {
    const response = await callSync(put(KEY), syncEnv({ MEDIA: store }));

    expect(response.status).toBe(200);

    expect(await response.json()).toEqual<MediaPutResponse>({
      basename,
      bytes: BODY.byteLength,
    });

    expect([...store.objects]).toEqual([
      [`${await userIdOf(KEY)}/${basename}`, BODY],
    ]);

    expect(await status(KEY, [basename])).toEqual<MediaStatusResponse>({
      missing: [],
      usage: { bytes: BODY.byteLength, objects: 1 },
    });
  });

  test('200: the same object again on a full quota', async () => {
    await callSync(put(KEY), syncEnv({ MEDIA: store }));
    await fillQuota(KEY, SYNC_MEDIA_QUOTA_BYTES);

    const response = await callSync(put(KEY), syncEnv({ MEDIA: store }));

    expect(response.status).toBe(200);
  });

  test('400: a basename that is not a content address', async () => {
    const response = await callSync(
      syncRequest('/v1/sync/media/photo.jpg', {
        key: KEY,
        method: 'PUT',
        body: BODY,
        headers: { 'content-length': String(BODY.byteLength) },
      }),
      syncEnv({ MEDIA: store }),
    );

    expect(response.status).toBe(400);

    expect(await response.json()).toEqual({ error: 'invalid_basename' });

    expect(store.objects.size).toBe(0);
  });

  test('413: a full byte quota', async () => {
    await fillQuota(KEY, SYNC_MEDIA_QUOTA_BYTES);

    const response = await callSync(put(KEY), syncEnv({ MEDIA: store }));

    expect(response.status).toBe(413);

    expect(await response.json()).toEqual({ error: 'media_quota_bytes' });

    expect(store.objects.size).toBe(0);
  });

  test('422: a body the bucket refuses for its checksum', async () => {
    await fillDailyBudget(BODY.byteLength);

    const response = await callSync(
      put(KEY),
      syncEnv({ MEDIA: fakeR2(undefined, { failPut: true }) }),
    );

    expect(response.status).toBe(422);

    expect(await response.json()).toEqual({ error: 'checksum_mismatch' });

    expect(await status(KEY, [basename])).toEqual<MediaStatusResponse>({
      missing: [basename],
      usage: { bytes: 0, objects: 0 },
    });

    expect((await callSync(put(KEY), syncEnv({ MEDIA: store }))).status).toBe(
      200,
    );
  });

  test('429: an address past its daily budget', async () => {
    await fillDailyBudget(1);

    const response = await callSync(put(OTHER_KEY), syncEnv({ MEDIA: store }));

    expect(response.status).toBe(429);

    expect(await response.json()).toEqual({ error: 'media_quota_daily' });

    expect(store.objects.size).toBe(0);

    expect(await status(OTHER_KEY, [basename])).toEqual<MediaStatusResponse>({
      missing: [basename],
      usage: { bytes: 0, objects: 0 },
    });
  });

  test('500: a bucket error other than a checksum', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const outage = new Error(
      'put: We encountered an internal error. Please try again. (10001)',
    );

    const response = await callSync(
      put(KEY),
      syncEnv({ MEDIA: fakeR2({ put: () => Promise.reject(outage) }) }),
    );

    expect(response.status).toBe(500);

    expect(await response.json()).toEqual({ error: 'internal_error' });

    expect(await status(KEY, [basename])).toEqual<MediaStatusResponse>({
      missing: [basename],
      usage: { bytes: 0, objects: 0 },
    });
  });

  test('503: no media bucket', async () => {
    const response = await callSync(put(KEY), syncEnv());

    expect(response.status).toBe(503);

    expect(await response.json()).toEqual({ error: 'media_unavailable' });
  });
});

describe('GET /v1/sync/media/:basename', () => {
  test('200: a stored object', async () => {
    await callSync(put(KEY), syncEnv({ MEDIA: store }));

    const response = await callSync(
      syncRequest(`/v1/sync/media/${basename}`, { key: KEY, method: 'GET' }),
      syncEnv({ MEDIA: store }),
    );

    expect(response.status).toBe(200);

    expect(new Uint8Array(await response.arrayBuffer())).toEqual(BODY);

    expect(response.headers.get('cache-control')).toBe(
      'private, max-age=31536000, immutable',
    );
  });

  test('400: a basename that is not a content address', async () => {
    const response = await callSync(
      syncRequest('/v1/sync/media/photo.jpg', { key: KEY, method: 'GET' }),
      syncEnv({ MEDIA: store }),
    );

    expect(response.status).toBe(400);

    expect(await response.json()).toEqual({ error: 'invalid_basename' });
  });

  test('404: an unknown key, which creates no user', async () => {
    const response = await callSync(
      syncRequest(`/v1/sync/media/${basename}`, { key: KEY, method: 'GET' }),
      syncEnv({ MEDIA: store }),
    );

    expect(response.status).toBe(404);

    expect(await response.json()).toEqual({ error: 'not_found' });

    expect(await userCount()).toBe(0);
  });
});

describe('POST /v1/sync/media/status', () => {
  test('200: a stored and an absent name', async () => {
    await callSync(put(KEY), syncEnv({ MEDIA: store }));

    const response = await callSync(
      jsonRequest('/v1/sync/media/status', KEY, {
        names: [basename, MISSING_BASENAME],
      }),
      syncEnv({ MEDIA: store }),
    );

    expect(response.status).toBe(200);

    expect(await response.json()).toEqual<MediaStatusResponse>({
      missing: [MISSING_BASENAME],
      usage: { bytes: BODY.byteLength, objects: 1 },
    });
  });

  test('200: an unknown key, which creates no user', async () => {
    const response = await callSync(
      jsonRequest('/v1/sync/media/status', KEY, { names: [basename] }),
      syncEnv({ MEDIA: store }),
    );

    expect(response.status).toBe(200);

    expect(await response.json()).toEqual<MediaStatusResponse>({
      missing: [basename],
      usage: { bytes: 0, objects: 0 },
    });

    expect(await userCount()).toBe(0);
  });

  test('200: a reserved object the bucket never stored', async () => {
    const userId = await repo.identities.ensureUserId(await keyHashOf(KEY));
    await repo.mediaObjects.reserveMediaObject(
      userId,
      { basename, bytes: 1, contentType: 'image/jpeg' },
      {
        maxBytes: SYNC_MEDIA_QUOTA_BYTES,
        maxObjects: SYNC_MEDIA_QUOTA_OBJECTS,
      },
    );

    const response = await callSync(
      jsonRequest('/v1/sync/media/status', KEY, { names: [basename] }),
      syncEnv({ MEDIA: store }),
    );

    expect(response.status).toBe(200);

    expect(await response.json()).toEqual<MediaStatusResponse>({
      missing: [basename],
      usage: { bytes: 1, objects: 1 },
    });
  });

  test('400: no names', async () => {
    const response = await callSync(
      jsonRequest('/v1/sync/media/status', KEY, {}),
      syncEnv({ MEDIA: store }),
    );

    expect(response.status).toBe(400);

    expect(await response.json()).toEqual({ error: 'names_required' });
  });

  test('413: more names than one batch takes', async () => {
    const response = await callSync(
      jsonRequest('/v1/sync/media/status', KEY, {
        names: Array.from(
          { length: SYNC_MEDIA_STATUS_MAX_NAMES + 1 },
          () => basename,
        ),
      }),
      syncEnv({ MEDIA: store }),
    );

    expect(response.status).toBe(413);

    expect(await response.json()).toEqual({ error: 'too_many_names' });
  });
});

describe('reserveMediaObject', () => {
  test('two reservations that each fit cannot together pass the cap', async () => {
    const userId = await repo.identities.ensureUserId(await keyHashOf(KEY));
    const quota = { maxBytes: 100, maxObjects: 10 };
    const results = await Promise.all([
      repo.mediaObjects.reserveMediaObject(
        userId,
        { basename: 'a.jpg', bytes: 60, contentType: 'image/jpeg' },
        quota,
      ),
      repo.mediaObjects.reserveMediaObject(
        userId,
        { basename: 'b.jpg', bytes: 60, contentType: 'image/jpeg' },
        quota,
      ),
    ]);

    expect(results.filter(Boolean)).toHaveLength(1);

    expect(await repo.mediaObjects.mediaUsage(userId)).toEqual({
      bytes: 60,
      objects: 1,
    });
  });

  test('the SQL cap agrees with mediaQuotaExceeded at each boundary', async () => {
    const cases: { usage: MediaUsage; added: number }[] = [
      { usage: { objects: 0, bytes: 0 }, added: 1 },
      { usage: { objects: SYNC_MEDIA_QUOTA_OBJECTS - 1, bytes: 0 }, added: 1 },
      { usage: { objects: SYNC_MEDIA_QUOTA_OBJECTS, bytes: 0 }, added: 1 },
      { usage: { objects: 1, bytes: SYNC_MEDIA_QUOTA_BYTES - 10 }, added: 10 },
      { usage: { objects: 1, bytes: SYNC_MEDIA_QUOTA_BYTES - 10 }, added: 11 },
    ];
    const verdicts = [];
    for (const [index, { usage, added }] of cases.entries()) {
      const userId = await repo.identities.ensureUserId(
        String(index).repeat(64),
      );
      if (usage.objects > 0) {
        await client.execute({
          sql: `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ?2)
                INSERT INTO media_objects (user_id, basename, bytes, content_type, committed)
                SELECT ?1, printf('%064x.jpg', i), CASE WHEN i = 1 THEN ?3 ELSE 0 END, 'image/jpeg', 1
                FROM n`,
          args: [userId, usage.objects, usage.bytes],
        });
      }

      verdicts.push({
        sql: await repo.mediaObjects.reserveMediaObject(
          userId,
          { basename: 'new.jpg', bytes: added, contentType: 'image/jpeg' },
          {
            maxBytes: SYNC_MEDIA_QUOTA_BYTES,
            maxObjects: SYNC_MEDIA_QUOTA_OBJECTS,
          },
        ),
        helper: mediaQuotaExceeded(usage, added) === null,
      });
    }

    expect(verdicts).toEqual([
      { sql: true, helper: true },
      { sql: true, helper: true },
      { sql: false, helper: false },
      { sql: true, helper: true },
      { sql: false, helper: false },
    ]);
  });
});
