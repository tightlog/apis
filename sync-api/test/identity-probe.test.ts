import type { Client } from '@libsql/client';
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
  vi,
} from 'vitest';
import { fakeFetch } from '@tightlog/worker-utils/testing';
import type { FakeFetch, FetchAnswer } from '@tightlog/worker-utils/testing';
import type { Db } from '@tightlog/worker-utils/sql';
import type { Env } from '../src/env';
import { registerResponseSchema } from '../src/http';
import type { IdentitySummary, RegisterResponse } from '../src/http';
import { syncRepositories } from './__fixtures__/syncRepositories.fixture';
import type { SyncRepositories } from './__fixtures__/syncRepositories.fixture';
import { catchRow } from './__fixtures__/catchRow.fixture';
import {
  callSync,
  clerkSession,
  jsonRequest,
  syncDb,
  syncEnv,
  syncKey,
  syncRequest,
  stringLike,
  UUID,
} from './__fixtures__/syncRequest.fixture';
import type { ClerkSession } from './__fixtures__/syncRequest.fixture';

const holder = vi.hoisted(() => ({ db: null as Db | null }));

vi.mock('@tightlog/worker-utils/sql', async importOriginal => ({
  ...(await importOriginal<object>()),
  libsqlDb: () => holder.db,
}));

const KEY = 'a'.repeat(64);
const TYPO_KEY = `${'a'.repeat(63)}b`;
const OTHER_KEY = 'c'.repeat(64);

let client: Client;
let repo: SyncRepositories;

beforeEach(async () => {
  const migrated = await syncDb();
  client = migrated.client;
  holder.db = migrated.db;
  repo = syncRepositories(migrated.db);
});

describe('getIdentitySummary', () => {
  test('reports an unknown key as unknown', async () => {
    expect(
      await repo.identities.getIdentitySummary(KEY),
    ).toEqual<IdentitySummary>({
      known: false,
      catches: 0,
    });
  });

  test('does not create the identity it was asked about', async () => {
    await repo.identities.getIdentitySummary(KEY);

    const count = await client.execute('SELECT COUNT(*) FROM users');
    expect(Number(count.rows[0]?.[0] ?? 0)).toBe(0);
  });

  test('reports a known key with its live catch count', async () => {
    await repo.upsertRows('catches', KEY, [
      catchRow('c1', 1000),
      catchRow('c2', 1000),
    ]);

    expect(
      await repo.identities.getIdentitySummary(KEY),
    ).toEqual<IdentitySummary>({
      known: true,
      catches: 2,
    });
  });

  test('does not count soft-deleted catches', async () => {
    await repo.upsertRows('catches', KEY, [
      catchRow('c1', 1000),
      catchRow('c2', 2000, { deletedAt: '2026-08-19T00:00:00.000Z' }),
    ]);

    expect(
      await repo.identities.getIdentitySummary(KEY),
    ).toEqual<IdentitySummary>({
      known: true,
      catches: 1,
    });
  });

  test('a one-character typo of a real key reads as unknown', async () => {
    await repo.upsertRows('catches', KEY, [catchRow('c1', 1000)]);

    expect(
      await repo.identities.getIdentitySummary(TYPO_KEY),
    ).toEqual<IdentitySummary>({
      known: false,
      catches: 0,
    });
  });

  test('does not leak the catches of another identity', async () => {
    await repo.upsertRows('catches', KEY, [catchRow('c1', 1000)]);
    await repo.upsertRows('catches', OTHER_KEY, [
      catchRow('c2', 1000),
      catchRow('c3', 1000),
    ]);

    expect(
      await repo.identities.getIdentitySummary(KEY),
    ).toEqual<IdentitySummary>({
      known: true,
      catches: 1,
    });
  });
});

const KEY_A = syncKey('1');
const KEY_B = syncKey('2');
const CLERK_USERS = 'GET https://api.clerk.com/v1/users/';

const clerkUserJson = {
  object: 'user',
  id: 'user_ana',
  first_name: 'Ana',
  last_name: 'Angler',
  primary_email_address_id: 'email_1',
  email_addresses: [
    { id: 'email_1', email_address: 'ana@example.com', linked_to: [] },
  ],
  phone_numbers: [],
  web3_wallets: [],
  external_accounts: [],
  saml_accounts: [],
  enterprise_accounts: [],
  passkeys: [],
};

let session: ClerkSession;

beforeAll(async () => {
  session = await clerkSession('user_ana');
});

describe('routes', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  function clerkEnv(): Env {
    return syncEnv({ CLERK_SECRET_KEY: 'sk_test', CLERK_JWT_KEY: session.pem });
  }

  function clerkAnswers(answer: FetchAnswer): FakeFetch {
    const clerk = fakeFetch({ [CLERK_USERS]: answer });
    vi.stubGlobal('fetch', clerk);
    return clerk;
  }

  describe('POST /v1/sync/register', () => {
    test('200: a new key', async () => {
      const response = await callSync(
        jsonRequest('/v1/sync/register', KEY_A, { deviceId: 'device-1' }),
        syncEnv(),
      );

      expect(response.status).toBe(200);

      expect(await response.json()).toEqual<RegisterResponse>({
        userId: stringLike(UUID),
        hasKeyEscrow: false,
      });
      const probe = await callSync(
        syncRequest('/v1/sync/identity', { key: KEY_A, method: 'GET' }),
        syncEnv(),
      );
      expect(await probe.json()).toEqual<IdentitySummary>({
        known: true,
        catches: 0,
      });
    });

    test('200: a key that registered before', async () => {
      const first = await callSync(
        jsonRequest('/v1/sync/register', KEY_A, { deviceId: 'device-1' }),
        syncEnv(),
      );
      const { userId } = registerResponseSchema.parse(await first.json());

      const response = await callSync(
        jsonRequest('/v1/sync/register', KEY_A, { deviceId: 'device-2' }),
        syncEnv(),
      );

      expect(response.status).toBe(200);

      expect(await response.json()).toEqual<RegisterResponse>({
        userId,
        hasKeyEscrow: false,
      });
    });

    test('200: a Clerk token this logbook already holds', async () => {
      clerkAnswers(Response.json(clerkUserJson));
      await callSync(
        jsonRequest('/v1/sync/register', KEY_A, { clerkToken: session.token }),
        clerkEnv(),
      );

      const response = await callSync(
        jsonRequest('/v1/sync/register', KEY_A, { clerkToken: session.token }),
        clerkEnv(),
      );

      expect(response.status).toBe(200);

      expect(await response.json()).toEqual<RegisterResponse>({
        userId: stringLike(UUID),
        hasKeyEscrow: false,
      });
    });

    test('200: Clerk down', async () => {
      const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
      clerkAnswers(new Response('{}', { status: 503 }));

      const response = await callSync(
        jsonRequest('/v1/sync/register', KEY_A, { clerkToken: session.token }),
        clerkEnv(),
      );

      expect(response.status).toBe(200);

      expect(await response.json()).toEqual<RegisterResponse>({
        userId: stringLike(UUID),
        hasKeyEscrow: false,
      });

      expect(logged.mock.calls.map(([line]) => String(line))).toEqual([
        JSON.stringify({ level: 'error', event: 'clerk-get-user', error: '' }),
      ]);
    });

    test('401: a Clerk token that does not verify', async () => {
      const response = await callSync(
        jsonRequest('/v1/sync/register', KEY_A, { clerkToken: 'not-a-jwt' }),
        clerkEnv(),
      );

      expect(response.status).toBe(401);

      expect(await response.json()).toEqual({ error: 'unauthorized' });
    });

    test('409: a Clerk account another logbook holds', async () => {
      clerkAnswers(Response.json(clerkUserJson));
      await callSync(
        jsonRequest('/v1/sync/register', KEY_A, { clerkToken: session.token }),
        clerkEnv(),
      );

      const response = await callSync(
        jsonRequest('/v1/sync/register', KEY_B, { clerkToken: session.token }),
        clerkEnv(),
      );

      expect(response.status).toBe(409);

      expect(await response.json()).toEqual({
        error: 'clerk_linked_elsewhere',
      });
    });
  });

  describe('GET /v1/sync/identity', () => {
    test('200: an unknown key', async () => {
      const response = await callSync(
        syncRequest('/v1/sync/identity', { key: KEY_A, method: 'GET' }),
        syncEnv(),
      );

      expect(response.status).toBe(200);

      expect(await response.json()).toEqual<IdentitySummary>({
        known: false,
        catches: 0,
      });
    });

    test('200: a key with a catch', async () => {
      await callSync(
        jsonRequest('/v1/sync/catches', KEY_A, {
          items: [{ id: 'c1', updatedAt: 1000, species: 'Tench' }],
        }),
        syncEnv(),
      );

      const response = await callSync(
        syncRequest('/v1/sync/identity', { key: KEY_A, method: 'GET' }),
        syncEnv(),
      );

      expect(response.status).toBe(200);

      expect(await response.json()).toEqual<IdentitySummary>({
        known: true,
        catches: 1,
      });
    });
  });
});
