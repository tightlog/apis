import { getPlatformProxy } from 'wrangler';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
  vi,
} from 'vitest';
import type { Db } from '@tightlog/worker-utils/sql';
import {
  callSync,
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

const HELLO_SHA256 =
  '2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824';

let proxy: Awaited<ReturnType<typeof getPlatformProxy<{ MEDIA: R2Bucket }>>>;

beforeAll(async () => {
  proxy = await getPlatformProxy<{ MEDIA: R2Bucket }>({
    environment: 'staging',
    persist: false,
  });
}, 60_000);

afterAll(async () => {
  await proxy.dispose();
});

beforeEach(async () => {
  holder.db = (await syncDb()).db;
});

function bufferedBucket(): R2Bucket {
  const bucket = proxy.env.MEDIA;
  return {
    ...bucket,
    // workerd knows the length of a request body and R2 needs it. A Node
    // Request body stream has no length, so read it first.
    put: async (key, value, options) =>
      bucket.put(key, await new Response(value).arrayBuffer(), options),
  };
}

describe('PUT /v1/sync/media/:basename, on R2', () => {
  test('200: a body that matches its basename', async () => {
    const response = await callSync(
      syncRequest(`/v1/sync/media/${HELLO_SHA256}.jpg`, {
        key: syncKey('a'),
        method: 'PUT',
        body: 'hello',
        headers: { 'content-length': '5' },
      }),
      syncEnv({ MEDIA: bufferedBucket() }),
    );

    expect(response.status).toBe(200);

    expect(await response.json()).toEqual({
      basename: `${HELLO_SHA256}.jpg`,
      bytes: 5,
    });
  });

  test('422: a body that does not match its basename', async () => {
    const response = await callSync(
      syncRequest(`/v1/sync/media/${'0'.repeat(64)}.jpg`, {
        key: syncKey('a'),
        method: 'PUT',
        body: 'hello',
        headers: { 'content-length': '5' },
      }),
      syncEnv({ MEDIA: bufferedBucket() }),
    );

    expect(response.status).toBe(422);

    expect(await response.json()).toEqual({ error: 'checksum_mismatch' });
  });
});
