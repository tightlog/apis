import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { Db } from '@tightlog/worker-utils/sql';
import { decryptKeyEscrow } from '../src/escrow/cipher';
import type { RegisterResponse } from '../src/http';
import { syncRepositories } from './__fixtures__/syncRepositories.fixture';
import type { SyncRepositories } from './__fixtures__/syncRepositories.fixture';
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
} from './__fixtures__/syncRequest.fixture';

const holder = vi.hoisted(() => ({ db: null as Db | null }));

vi.mock('@tightlog/worker-utils/sql', async importOriginal => ({
  ...(await importOriginal<object>()),
  libsqlDb: () => holder.db,
}));

const KEY = syncKey('e');
const SECRET = Buffer.from('s'.repeat(32)).toString('base64');

let repo: SyncRepositories;

beforeEach(async () => {
  const migrated = await syncDb();
  holder.db = migrated.db;
  repo = syncRepositories(migrated.db);
});

async function register(): Promise<unknown> {
  const response = await callSync(
    jsonRequest('/v1/sync/register', KEY, { deviceId: 'device-1' }),
    syncEnv(),
  );
  return response.json();
}

describe('POST /v1/sync/escrow-key', () => {
  test('200: a configured secret', async () => {
    const response = await callSync(
      syncRequest('/v1/sync/escrow-key', { key: KEY }),
      syncEnv({ KEY_ESCROW_SECRET: SECRET }),
    );

    expect(response.status).toBe(200);

    expect(await response.json()).toEqual({ ok: true });

    expect(await register()).toEqual<RegisterResponse>({
      userId: stringLike(UUID),
      hasKeyEscrow: true,
    });
    const keyHash = await keyHashOf(KEY);
    const user = await repo.identities.getOrCreateUser(keyHash);
    expect(
      await decryptKeyEscrow(SECRET, user.keyEscrow ?? '', {
        userId: user.id,
        keyHash,
      }),
    ).toBe(KEY);
  });

  test('503: a secret that is not 32 bytes', async () => {
    const response = await callSync(
      syncRequest('/v1/sync/escrow-key', { key: KEY }),
      syncEnv({ KEY_ESCROW_SECRET: Buffer.from('short').toString('base64') }),
    );

    expect(response.status).toBe(503);

    expect(await response.json()).toEqual({ error: 'not_configured' });

    expect(await register()).toEqual<RegisterResponse>({
      userId: stringLike(UUID),
      hasKeyEscrow: false,
    });
  });
});

describe('DELETE /v1/sync/escrow-key', () => {
  test('200: an escrowed key', async () => {
    await callSync(
      syncRequest('/v1/sync/escrow-key', { key: KEY }),
      syncEnv({ KEY_ESCROW_SECRET: SECRET }),
    );

    const response = await callSync(
      syncRequest('/v1/sync/escrow-key', { key: KEY, method: 'DELETE' }),
      syncEnv(),
    );

    expect(response.status).toBe(200);

    expect(await response.json()).toEqual({ ok: true });

    expect(await register()).toEqual<RegisterResponse>({
      userId: stringLike(UUID),
      hasKeyEscrow: false,
    });
  });
});
