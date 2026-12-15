import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { fakeR2 } from '@tightlog/worker-utils/testing';
import type { FakeR2 } from '@tightlog/worker-utils/testing';
import type { Db } from '@tightlog/worker-utils/sql';
import {
  SCHEMA_VERSION_HEADER,
  SYNC_PUSH_MAX_ROWS,
  SYNC_TABLE_NAMES,
} from '../src/http';
import type { TableDigest } from '../src/http';
import {
  callSync,
  jsonRequest,
  keyHashOf,
  syncDb,
  syncEnv,
  syncKey,
  syncRequest,
} from './__fixtures__/syncRequest.fixture';

const holder = vi.hoisted(() => ({ db: null as Db | null }));

vi.mock('@tightlog/worker-utils/sql', async importOriginal => ({
  ...(await importOriginal<object>()),
  libsqlDb: () => holder.db,
}));

const KEY = syncKey('d');
const CREATED = '2026-08-19T08:00:00.000Z';
const PHOTO = new TextEncoder().encode('photo bytes');

let store: FakeR2;

beforeEach(async () => {
  holder.db = (await syncDb()).db;
  store = fakeR2();
});

afterEach(() => {
  vi.restoreAllMocks();
});

function catchInput(id: string, updatedAt: number) {
  return {
    id,
    updatedAt,
    deletedAt: null,
    species: 'Tench',
    caughtAt: CREATED,
    createdAt: CREATED,
  };
}

function catchPulled(id: string, updatedAt: number) {
  return {
    ...catchInput(id, updatedAt),
    weightKg: null,
    lengthCm: null,
    timeUnknown: false,
    spotId: null,
    sessionId: null,
    method: '',
    weather: '',
    airTempC: null,
    windKph: null,
    pressureHpa: null,
    latitude: null,
    longitude: null,
    released: false,
    landed: true,
    pinned: false,
    bait: '',
    hookBait: '',
    pegId: null,
    peg: '',
    swim: '',
    depthM: null,
    distanceM: null,
    rigId: null,
    quantity: 1,
    riverLevelM: null,
    riverTrend: null,
    notes: '',
  };
}

async function pushCatches(items: unknown[]): Promise<void> {
  await callSync(
    jsonRequest('/v1/sync/catches', KEY, { items }),
    syncEnv({ MEDIA: store }),
  );
}

function emptyDigests(): Record<string, TableDigest> {
  return Object.fromEntries(
    SYNC_TABLE_NAMES.map(table => [table, { count: 0, hash: 0 }]),
  );
}

describe('GET /v1/sync/:table', () => {
  test('200: an after cursor pages by server sequence', async () => {
    await pushCatches([catchInput('late', 100), catchInput('early', 200)]);

    const response = await callSync(
      syncRequest('/v1/sync/catches?after=1', { key: KEY, method: 'GET' }),
      syncEnv(),
    );

    expect(response.status).toBe(200);

    expect(await response.json()).toEqual({
      items: [catchPulled('early', 200)],
      cursor: 2,
      hasMore: false,
    });
  });

  test('200: a since stamp from an older build', async () => {
    await pushCatches([catchInput('late', 100), catchInput('early', 200)]);

    const response = await callSync(
      syncRequest('/v1/sync/catches?since=100', { key: KEY, method: 'GET' }),
      syncEnv(),
    );

    expect(response.status).toBe(200);

    expect(await response.json()).toEqual({
      items: [catchPulled('early', 200)],
      nextSince: null,
    });
  });

  test('401: no sync key', async () => {
    const response = await callSync(
      new Request('https://sync.test/v1/sync/catches?after=0'),
      syncEnv(),
    );

    expect(response.status).toBe(401);

    expect(await response.json()).toEqual({ error: 'unauthorized' });
  });

  test('404: a table that does not sync', async () => {
    const response = await callSync(
      syncRequest('/v1/sync/users?after=0', { key: KEY, method: 'GET' }),
      syncEnv(),
    );

    expect(response.status).toBe(404);

    expect(await response.json()).toEqual({ error: 'unknown_table' });
  });

  test('426: an older schema version', async () => {
    const response = await callSync(
      syncRequest('/v1/sync/catches?after=0', {
        key: KEY,
        method: 'GET',
        headers: { [SCHEMA_VERSION_HEADER]: '0' },
      }),
      syncEnv(),
    );

    expect(response.status).toBe(426);

    expect(await response.json()).toEqual({ error: 'schema_outdated' });
  });
});

describe('POST /v1/sync/:table', () => {
  test('200: a new catch', async () => {
    const response = await callSync(
      jsonRequest('/v1/sync/catches', KEY, {
        items: [catchInput('c1', 1000)],
      }),
      syncEnv(),
    );

    expect(response.status).toBe(200);

    expect(await response.json()).toEqual({
      items: [catchPulled('c1', 1000)],
    });
    const read = await callSync(
      syncRequest('/v1/sync/catches?after=0', { key: KEY, method: 'GET' }),
      syncEnv(),
    );
    expect(await read.json()).toEqual({
      items: [catchPulled('c1', 1000)],
      cursor: 1,
      hasMore: false,
    });
  });

  test('200: rows with no id store nothing', async () => {
    const response = await callSync(
      jsonRequest('/v1/sync/catches', KEY, { items: [{ updatedAt: 1000 }] }),
      syncEnv(),
    );

    expect(response.status).toBe(200);

    expect(await response.json()).toEqual({ items: [] });
  });

  test('200: a deleted photo no live row shows leaves the bucket', async () => {
    const basename = `${await keyHashOf(new TextDecoder().decode(PHOTO))}.jpg`;
    await callSync(
      syncRequest(`/v1/sync/media/${basename}`, {
        key: KEY,
        method: 'PUT',
        body: PHOTO,
        headers: { 'content-length': String(PHOTO.byteLength) },
      }),
      syncEnv({ MEDIA: store }),
    );
    const photo = { id: 'm1', catchId: 'c1', basename, createdAt: CREATED };

    const response = await callSync(
      jsonRequest('/v1/sync/catch_media', KEY, {
        items: [{ ...photo, updatedAt: 1000, deletedAt: CREATED }],
      }),
      syncEnv({ MEDIA: store }),
    );

    expect(response.status).toBe(200);

    expect([...store.objects.keys()]).toEqual([]);
    const status = await callSync(
      jsonRequest('/v1/sync/media/status', KEY, { names: [basename] }),
      syncEnv({ MEDIA: store }),
    );
    expect(await status.json()).toEqual({
      missing: [basename],
      usage: { bytes: 0, objects: 0 },
    });
  });

  test('400: no items', async () => {
    const response = await callSync(
      jsonRequest('/v1/sync/catches', KEY, {}),
      syncEnv(),
    );

    expect(response.status).toBe(400);

    expect(await response.json()).toEqual({ error: 'items_required' });
  });

  test('413: more rows than one push takes', async () => {
    const response = await callSync(
      jsonRequest('/v1/sync/catches', KEY, {
        items: Array.from({ length: SYNC_PUSH_MAX_ROWS + 1 }, (_, i) =>
          catchInput(`c${i}`, 1000),
        ),
      }),
      syncEnv(),
    );

    expect(response.status).toBe(413);

    expect(await response.json()).toEqual({ error: 'too_many_rows' });
  });
});

describe('GET /v1/sync/digest', () => {
  test('200: one live catch', async () => {
    await pushCatches([catchInput('c1', 1000)]);

    const response = await callSync(
      syncRequest('/v1/sync/digest', { key: KEY, method: 'GET' }),
      syncEnv(),
    );

    expect(response.status).toBe(200);

    expect(await response.json()).toEqual({
      tables: { ...emptyDigests(), catches: { count: 1, hash: 1000 } },
    });
  });
});
