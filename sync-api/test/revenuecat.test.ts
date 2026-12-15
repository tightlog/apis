import { afterEach, describe, expect, test, vi } from 'vitest';
import { ResponseError } from '@tightlog/worker-utils/api';
import { fakeFetch, testEnv } from '@tightlog/worker-utils/testing';
import type { EnvOverrides, FetchAnswer } from '@tightlog/worker-utils/testing';
import revenueCatService from '../src/services/revenuecat/revenuecat-service';
import type { Env } from '../src/env';

const NOW = Date.parse('2026-07-27T12:00:00.000Z');
const APP_USER_ID = '$RCAnonymousID:8f3c2b1a4d5e6f708192a3b4c5d6e7f8';
const TXN = '1000000652379790';

function env(overrides: EnvOverrides<Env> = {}): Env {
  return testEnv<Env>({
    TURSO_DATABASE_URL: 'libsql://test',
    SENTRY_DSN: '',
    REVENUECAT_SECRET_KEY: 'sk_test',
    REVENUECAT_ENTITLEMENT_IDS: 'pro',
    ...overrides,
  });
}

function envWithout(...keys: (keyof Env)[]): Env {
  const next = env();

  for (const key of keys) {
    delete next[key];
  }

  return next;
}

interface Refusal {
  status: number;
  error: string;
}

async function verdict(check: Promise<void>): Promise<Refusal | 'verified'> {
  try {
    await check;
    return 'verified';
  } catch (error) {
    if (error instanceof ResponseError) {
      return { status: error.status, error: error.code };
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
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function revenueCatAnswers(answer: FetchAnswer) {
  const revenueCat = fakeFetch({ 'GET https://api.revenuecat.com/': answer });
  vi.stubGlobal('fetch', revenueCat);
  return revenueCat;
}

describe('revenueCatService', () => {
  describe('canClaimRevenueCatId', () => {
    const keyHash = 'a'.repeat(64);

    test('the caller sync key hash', () => {
      expect(
        revenueCatService.canClaimRevenueCatId(keyHash, keyHash, null),
      ).toBe(true);
    });

    test('an id that is not the sync key hash', () => {
      expect(
        revenueCatService.canClaimRevenueCatId('e2e-app-user', keyHash, null),
      ).toBe(false);
    });

    test('no id', () => {
      expect(
        revenueCatService.canClaimRevenueCatId(null, keyHash, keyHash),
      ).toBe(false);
    });

    test('an id RevenueCat would not issue', () => {
      expect(
        revenueCatService.canClaimRevenueCatId('../evil', keyHash, '../evil'),
      ).toBe(false);
    });

    test('the pinned e2e customer', () => {
      expect(
        revenueCatService.canClaimRevenueCatId(
          'e2e-app-user',
          keyHash,
          'e2e-app-user',
        ),
      ).toBe(true);
    });

    test('a pin with spaces around it', () => {
      expect(
        revenueCatService.canClaimRevenueCatId(
          'e2e-app-user',
          keyHash,
          ' e2e-app-user ',
        ),
      ).toBe(true);
    });

    test('a blank pin', () => {
      expect(
        revenueCatService.canClaimRevenueCatId('e2e-app-user', keyHash, '  '),
      ).toBe(false);
    });
  });

  describe('verifyPurchaseIdentity', () => {
    test('no REVENUECAT_SECRET_KEY', async () => {
      const result = await verdict(
        revenueCatService.verifyPurchaseIdentity(
          envWithout('REVENUECAT_SECRET_KEY'),
          APP_USER_ID,
          TXN,
          NOW,
        ),
      );

      expect(result).toEqual<Refusal>({
        status: 503,
        error: 'not_configured',
      });
    });

    test('a malformed app user id, which never reaches the RevenueCat path', async () => {
      const revenueCat = revenueCatAnswers(new Response('{}'));

      const result = await verdict(
        revenueCatService.verifyPurchaseIdentity(env(), '../evil', TXN, NOW),
      );

      expect(result).toEqual<Refusal>({
        status: 400,
        error: 'invalid_app_user_id',
      });

      expect(revenueCat.calls).toEqual([]);
    });

    test('no transaction id', async () => {
      const result = await verdict(
        revenueCatService.verifyPurchaseIdentity(env(), APP_USER_ID, '', NOW),
      );

      expect(result).toEqual<Refusal>({
        status: 400,
        error: 'transaction_required',
      });
    });

    test('a transaction id with a slash', async () => {
      const result = await verdict(
        revenueCatService.verifyPurchaseIdentity(
          env(),
          APP_USER_ID,
          'txn/1',
          NOW,
        ),
      );

      expect(result).toEqual<Refusal>({
        status: 400,
        error: 'transaction_required',
      });
    });

    test('an unknown customer', async () => {
      revenueCatAnswers(new Response('{}', { status: 404 }));

      const result = await verdict(
        revenueCatService.verifyPurchaseIdentity(env(), APP_USER_ID, TXN, NOW),
      );

      expect(result).toEqual<Refusal>({
        status: 404,
        error: 'unknown_customer',
      });
    });

    test('a customer whose entitlement expired', async () => {
      revenueCatAnswers(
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

      expect(result).toEqual<Refusal>({
        status: 403,
        error: 'no_active_entitlement',
      });
    });

    test('an entitled customer whose purchase the caller does not hold', async () => {
      revenueCatAnswers(Response.json(entitledSubscriber('victims-txn')));

      const result = await verdict(
        revenueCatService.verifyPurchaseIdentity(env(), APP_USER_ID, TXN, NOW),
      );

      expect(result).toEqual<Refusal>({
        status: 403,
        error: 'purchase_not_owned',
      });
    });

    test('an entitled customer who holds the purchase', async () => {
      const revenueCat = revenueCatAnswers(Response.json(entitledSubscriber()));

      const result = await verdict(
        revenueCatService.verifyPurchaseIdentity(env(), APP_USER_ID, TXN, NOW),
      );

      expect(result).toBe('verified');

      expect(
        revenueCat.calls.map(call => ({
          url: call.url,
          authorization: call.headers.get('authorization'),
        })),
      ).toEqual([
        {
          url: 'https://api.revenuecat.com/v1/subscribers/%24RCAnonymousID%3A8f3c2b1a4d5e6f708192a3b4c5d6e7f8',
          authorization: 'Bearer sk_test',
        },
      ]);
    });

    test('RevenueCat down', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      revenueCatAnswers(new Error('network down'));

      const result = await verdict(
        revenueCatService.verifyPurchaseIdentity(env(), APP_USER_ID, TXN, NOW),
      );

      expect(result).toEqual<Refusal>({
        status: 502,
        error: 'revenuecat_unreachable',
      });
    });
  });
});
