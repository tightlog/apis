import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { fakeFetch, fakeRateLimiter } from '@tightlog/worker-utils/testing';
import type { FakeFetch, FetchAnswer } from '@tightlog/worker-utils/testing';
import type { Db } from '@tightlog/worker-utils/sql';
import type {
  AdoptPurchaseResponse,
  RecoveryNoticesResponse,
  RegisterResponse,
} from '../src/http';
import { registerResponseSchema } from '../src/http';
import type { Env } from '../src/env';
import {
  callSync,
  jsonRequest,
  keyHashOf,
  syncKey,
  syncRequest,
  syncEnv,
  syncDb,
  stringLike,
  UUID,
  ISO_INSTANT,
} from './__fixtures__/syncRequest.fixture';

const holder = vi.hoisted(() => ({ db: null as Db | null }));

vi.mock('@tightlog/worker-utils/sql', async importOriginal => ({
  ...(await importOriginal<object>()),
  libsqlDb: () => holder.db,
}));

const VICTIM_KEY = syncKey('a');
const CALLER_KEY = syncKey('b');
const TRANSACTION = 'txn-1';
const SECRET = Buffer.from('s'.repeat(32)).toString('base64');
const REVENUECAT = 'GET https://api.revenuecat.com/';

const subscriber = {
  subscriber: {
    entitlements: {
      'fish-logbook Pro': {
        expires_date: '2999-01-01T00:00:00Z',
        product_identifier: 'pro',
      },
    },
    subscriptions: {
      pro: {
        expires_date: '2999-01-01T00:00:00Z',
        store_transaction_id: TRANSACTION,
        store: 'app_store',
      },
    },
  },
};

let victimHash: string;
let victimId: string;
let revenueCat: FakeFetch;

function revenueCatAnswers(answer: FetchAnswer): void {
  revenueCat = fakeFetch({ [REVENUECAT]: answer });
  vi.stubGlobal('fetch', revenueCat);
}

async function register(key: string, body: object = {}): Promise<unknown> {
  const response = await callSync(
    jsonRequest('/v1/sync/register', key, body),
    syncEnv(),
  );
  return response.json();
}

beforeEach(async () => {
  holder.db = (await syncDb()).db;
  victimHash = await keyHashOf(VICTIM_KEY);
  const victim = await callSync(
    jsonRequest('/v1/sync/register', VICTIM_KEY, {
      revenueCatAppUserId: victimHash,
    }),
    syncEnv(),
  );
  victimId = registerResponseSchema.parse(await victim.json()).userId;
  await callSync(
    jsonRequest('/v1/sync/catches', VICTIM_KEY, {
      items: [{ id: 'c1', updatedAt: 1000, species: 'Tench' }],
    }),
    syncEnv(),
  );
  await callSync(
    syncRequest('/v1/sync/escrow-key', { key: VICTIM_KEY }),
    syncEnv({ KEY_ESCROW_SECRET: SECRET }),
  );
  revenueCatAnswers(Response.json(subscriber));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function purchaseEnv(overrides: Partial<Env> = {}): Env {
  return syncEnv({
    REVENUECAT_SECRET_KEY: 'sk_test',
    REVENUECAT_ENTITLEMENT_IDS: 'fish-logbook Pro',
    ADOPT_RATE_LIMITER: fakeRateLimiter(),
    ...overrides,
  });
}

async function notices(key: string): Promise<RecoveryNoticesResponse> {
  const response = await callSync(
    syncRequest('/v1/sync/recovery-notices', { key, method: 'GET' }),
    syncEnv(),
  );
  return response.json();
}

describe('POST /v1/sync/adopt-purchase', () => {
  test('200: a purchase another key holds', async () => {
    const response = await callSync(
      jsonRequest('/v1/sync/adopt-purchase', CALLER_KEY, {
        appUserId: victimHash,
        storeTransactionId: TRANSACTION,
      }),
      purchaseEnv(),
    );

    expect(response.status).toBe(200);

    expect(await response.json()).toEqual<AdoptPurchaseResponse>({
      userId: victimId,
    });

    expect(await register(CALLER_KEY)).toEqual<RegisterResponse>({
      userId: victimId,
      hasKeyEscrow: false,
    });

    expect(await notices(VICTIM_KEY)).toEqual({
      items: [
        {
          id: stringLike(UUID),
          kind: 'account_relinked',
          createdAt: stringLike(ISO_INSTANT),
        },
      ],
    });

    expect(await notices(CALLER_KEY)).toEqual({ items: [] });
  });

  test('200: a purchase this key already holds', async () => {
    const response = await callSync(
      jsonRequest('/v1/sync/adopt-purchase', VICTIM_KEY, {
        appUserId: victimHash,
        storeTransactionId: TRANSACTION,
      }),
      purchaseEnv(),
    );

    expect(response.status).toBe(200);

    expect(await response.json()).toEqual<AdoptPurchaseResponse>({
      userId: victimId,
    });

    expect(await register(VICTIM_KEY)).toEqual<RegisterResponse>({
      userId: victimId,
      hasKeyEscrow: true,
    });

    expect(await notices(VICTIM_KEY)).toEqual({ items: [] });
  });

  test('400: no app user id', async () => {
    const response = await callSync(
      jsonRequest('/v1/sync/adopt-purchase', CALLER_KEY, {
        storeTransactionId: TRANSACTION,
      }),
      purchaseEnv(),
    );

    expect(response.status).toBe(400);

    expect(await response.json()).toEqual({ error: 'app_user_id_required' });

    expect(revenueCat.calls).toEqual([]);
  });

  test('403: a purchase the caller does not hold', async () => {
    const response = await callSync(
      jsonRequest('/v1/sync/adopt-purchase', CALLER_KEY, {
        appUserId: victimHash,
        storeTransactionId: 'txn-other',
      }),
      purchaseEnv(),
    );

    expect(response.status).toBe(403);

    expect(await response.json()).toEqual({ error: 'purchase_not_owned' });

    expect(await notices(VICTIM_KEY)).toEqual({ items: [] });
  });

  test('404: a customer RevenueCat does not know', async () => {
    revenueCatAnswers(new Response('{}', { status: 404 }));

    const response = await callSync(
      jsonRequest('/v1/sync/adopt-purchase', CALLER_KEY, {
        appUserId: victimHash,
        storeTransactionId: TRANSACTION,
      }),
      purchaseEnv(),
    );

    expect(response.status).toBe(404);

    expect(await response.json()).toEqual({ error: 'unknown_customer' });

    expect(await notices(VICTIM_KEY)).toEqual({ items: [] });

    expect(await register(VICTIM_KEY)).toEqual<RegisterResponse>({
      userId: victimId,
      hasKeyEscrow: true,
    });
  });

  test('404: a customer no logbook has claimed', async () => {
    const unclaimed = 'c'.repeat(64);

    const response = await callSync(
      jsonRequest('/v1/sync/adopt-purchase', CALLER_KEY, {
        appUserId: unclaimed,
        storeTransactionId: TRANSACTION,
      }),
      purchaseEnv(),
    );

    expect(response.status).toBe(404);

    expect(await response.json()).toEqual({ error: 'no_linked_identity' });
  });

  test('409: a caller with a logbook of its own', async () => {
    await callSync(
      jsonRequest('/v1/sync/catches', CALLER_KEY, {
        items: [{ id: 'c2', updatedAt: 1000, species: 'Roach' }],
      }),
      syncEnv(),
    );

    const response = await callSync(
      jsonRequest('/v1/sync/adopt-purchase', CALLER_KEY, {
        appUserId: victimHash,
        storeTransactionId: TRANSACTION,
      }),
      purchaseEnv(),
    );

    expect(response.status).toBe(409);

    expect(await response.json()).toEqual({ error: 'existing_data' });

    expect(await notices(VICTIM_KEY)).toEqual({ items: [] });
  });

  test('429: an app user id past its limit', async () => {
    const limiter = fakeRateLimiter({ allow: 1 });

    const response = await callSync(
      jsonRequest('/v1/sync/adopt-purchase', CALLER_KEY, {
        appUserId: victimHash,
        storeTransactionId: TRANSACTION,
      }),
      purchaseEnv({ ADOPT_RATE_LIMITER: limiter }),
    );

    expect(response.status).toBe(429);

    expect(limiter.keys).toEqual([await keyHashOf(CALLER_KEY), victimHash]);

    expect(revenueCat.calls).toEqual([]);
  });

  test('502: RevenueCat down', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    revenueCatAnswers(new Response('{}', { status: 503 }));

    const response = await callSync(
      jsonRequest('/v1/sync/adopt-purchase', CALLER_KEY, {
        appUserId: victimHash,
        storeTransactionId: TRANSACTION,
      }),
      purchaseEnv(),
    );

    expect(response.status).toBe(502);

    expect(await response.json()).toEqual({ error: 'revenuecat_unreachable' });
  });

  test('503: no RevenueCat secret', async () => {
    const env = purchaseEnv();
    delete env.REVENUECAT_SECRET_KEY;

    const response = await callSync(
      jsonRequest('/v1/sync/adopt-purchase', CALLER_KEY, {
        appUserId: victimHash,
        storeTransactionId: TRANSACTION,
      }),
      env,
    );

    expect(response.status).toBe(503);

    expect(await response.json()).toEqual({ error: 'not_configured' });

    expect(revenueCat.calls).toEqual([]);
  });
});

describe('POST /v1/sync/recovery-notices/ack', () => {
  test('200: a notice the key has read', async () => {
    await callSync(
      jsonRequest('/v1/sync/adopt-purchase', CALLER_KEY, {
        appUserId: victimHash,
        storeTransactionId: TRANSACTION,
      }),
      purchaseEnv(),
    );
    const [notice] = (await notices(VICTIM_KEY)).items;

    const response = await callSync(
      jsonRequest('/v1/sync/recovery-notices/ack', VICTIM_KEY, {
        ids: [notice?.id],
      }),
      syncEnv(),
    );

    expect(response.status).toBe(200);

    expect(await response.json()).toEqual({ ok: true });

    expect(await notices(VICTIM_KEY)).toEqual({ items: [] });
  });
});

describe('POST /v1/sync/register, the pinned e2e customer', () => {
  const E2E_KEY = syncKey('c');
  const E2E_CUSTOMER = 'e2e-app-user';

  test('200: claims the customer with E2E_REVENUECAT_APP_USER_ID set', async () => {
    const response = await callSync(
      jsonRequest('/v1/sync/register', E2E_KEY, {
        revenueCatAppUserId: E2E_CUSTOMER,
      }),
      syncEnv({ E2E_REVENUECAT_APP_USER_ID: E2E_CUSTOMER }),
    );

    expect(response.status).toBe(200);
    const { userId } = registerResponseSchema.parse(await response.json());
    const adopted = await callSync(
      jsonRequest('/v1/sync/adopt-purchase', CALLER_KEY, {
        appUserId: E2E_CUSTOMER,
        storeTransactionId: TRANSACTION,
      }),
      purchaseEnv(),
    );
    expect(await adopted.json()).toEqual<AdoptPurchaseResponse>({ userId });
  });

  test('200: leaves the customer unclaimed with E2E_REVENUECAT_APP_USER_ID unset', async () => {
    const response = await callSync(
      jsonRequest('/v1/sync/register', E2E_KEY, {
        revenueCatAppUserId: E2E_CUSTOMER,
      }),
      syncEnv(),
    );

    expect(response.status).toBe(200);
    const adopted = await callSync(
      jsonRequest('/v1/sync/adopt-purchase', CALLER_KEY, {
        appUserId: E2E_CUSTOMER,
        storeTransactionId: TRANSACTION,
      }),
      purchaseEnv(),
    );
    expect(await adopted.json()).toEqual({ error: 'no_linked_identity' });
  });
});
