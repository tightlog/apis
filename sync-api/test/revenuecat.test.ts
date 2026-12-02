import { afterEach, describe, expect, test, vi } from 'vitest';
import { ResponseError } from '@tightlog/worker-utils/request/error';
import { canClaimRevenueCatId } from '../src/revenuecat';
import { revenueCatService } from '../src/services/revenuecat-service';
import type { Env } from '../src/types';

const NOW = Date.parse('2026-07-27T12:00:00.000Z');
const APP_USER_ID = '$RCAnonymousID:8f3c2b1a4d5e6f708192a3b4c5d6e7f8';
const TXN = '1000000652379790';

type EnvOverrides = {
  [K in keyof Env]?: Env[K];
};

function env(overrides: EnvOverrides = {}): Env {
  return {
    TURSO_DATABASE_URL: 'libsql://test',
    SENTRY_DSN: '',
    SENTRY_ENVIRONMENT: 'test',
    REVENUECAT_SECRET_KEY: 'sk_test',
    REVENUECAT_ENTITLEMENT_IDS: 'pro',
    ...overrides,
  };
}

function envWithout(...keys: (keyof Env)[]): Env {
  const next = env();

  for (const key of keys) {
    delete next[key];
  }

  return next;
}

async function verdict(check: Promise<void>): Promise<number | 'verified'> {
  try {
    await check;
    return 'verified';
  } catch (error) {
    if (error instanceof ResponseError) {
      return error.status;
    }

    throw error;
  }
}

function entitledSubscriber(txn = TXN) {
  return {
    subscriber: {
      entitlements: {
        pro: { expires_date: null, product_identifier: 'annual' },
      },
      subscriptions: {
        annual: {
          expires_date: null,
          store_transaction_id: txn,
          store: 'app_store',
        },
      },
    },
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

function stubFetch(response: Response | Error) {
  return vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(() =>
      response instanceof Error
        ? Promise.reject(response)
        : Promise.resolve(response),
    );
}

describe('canClaimRevenueCatId', () => {
  const keyHash = 'a'.repeat(64);

  test('claims the caller sync key', () => {
    expect(canClaimRevenueCatId(keyHash, keyHash, null)).toBe(true);
  });

  test('rejects an id that is not the sync key', () => {
    expect(canClaimRevenueCatId('e2e-app-user', keyHash, null)).toBe(false);
  });

  test('claims the pinned e2e customer', () => {
    expect(canClaimRevenueCatId('e2e-app-user', keyHash, 'e2e-app-user')).toBe(
      true,
    );
  });

  test('does not treat a blank pin as a match', () => {
    expect(canClaimRevenueCatId('e2e-app-user', keyHash, '  ')).toBe(false);
  });
});

describe('verifyPurchaseIdentity', () => {
  test('is unconfigured without the secret rather than open', async () => {
    const result = await verdict(
      revenueCatService.verifyPurchaseIdentity(
        envWithout('REVENUECAT_SECRET_KEY'),
        APP_USER_ID,
        TXN,
        NOW,
      ),
    );
    expect(result).toBe(501);
  });

  test('rejects a malformed app user id before calling out', async () => {
    const fetchSpy = stubFetch(new Response('{}'));
    const result = await verdict(
      revenueCatService.verifyPurchaseIdentity(env(), '../evil', TXN, NOW),
    );
    expect(result).toBe(400);

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  test('refuses when no transaction id proves ownership', async () => {
    const fetchSpy = stubFetch(new Response('{}'));
    const result = await verdict(
      revenueCatService.verifyPurchaseIdentity(env(), APP_USER_ID, '', NOW),
    );
    expect(result).toBe(400);

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  test('an unknown customer is a 404, not an adoption', async () => {
    stubFetch(new Response('{}', { status: 404 }));
    const result = await verdict(
      revenueCatService.verifyPurchaseIdentity(env(), APP_USER_ID, TXN, NOW),
    );
    expect(result).toBe(404);
  });

  test('a real but un-entitled customer is refused', async () => {
    stubFetch(
      Response.json({
        subscriber: {
          entitlements: { pro: { expires_date: '2026-07-01T00:00:00Z' } },
          subscriptions: {},
        },
      }),
    );

    const result = await verdict(
      revenueCatService.verifyPurchaseIdentity(env(), APP_USER_ID, TXN, NOW),
    );
    expect(result).toBe(403);
  });

  test('an entitled customer whose purchase the caller does not hold is refused', async () => {
    stubFetch(Response.json(entitledSubscriber('victims-txn')));

    const result = await verdict(
      revenueCatService.verifyPurchaseIdentity(env(), APP_USER_ID, TXN, NOW),
    );
    expect(result).toBe(403);
  });

  test('an entitled customer who holds the purchase verifies', async () => {
    const fetchSpy = stubFetch(Response.json(entitledSubscriber()));

    const result = await verdict(
      revenueCatService.verifyPurchaseIdentity(env(), APP_USER_ID, TXN, NOW),
    );
    expect(result).toBe('verified');

    const firstCall = fetchSpy.mock.calls[0];
    if (firstCall === undefined) {
      throw new Error('expected a RevenueCat fetch');
    }

    const [url, init] = firstCall;

    expect(url).toBe(
      'https://api.revenuecat.com/v1/subscribers/%24RCAnonymousID%3A8f3c2b1a4d5e6f708192a3b4c5d6e7f8',
    );

    expect(new Headers(init?.headers).get('authorization')).toBe(
      'Bearer sk_test',
    );
  });

  test('a RevenueCat outage fails', async () => {
    stubFetch(new Error('network down'));
    const result = await verdict(
      revenueCatService.verifyPurchaseIdentity(env(), APP_USER_ID, TXN, NOW),
    );
    expect(result).toBe(502);
  });
});
