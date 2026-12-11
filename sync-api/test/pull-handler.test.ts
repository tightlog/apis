import { beforeEach, describe, expect, test, vi } from 'vitest';
import { z } from 'zod';
import type { Db } from '@tightlog/worker-utils/services/libsql';
import { SyncRepo } from '../src/repo';
import { catchRow } from './__fixtures__/catchRow.fixture';
import {
  callSync,
  keyHashOf,
  syncKey,
  syncRequest,
  testEnv,
} from './__fixtures__/syncRequest.fixture';
import { migratedDb } from './sqlite-db';

const holder = vi.hoisted(() => ({ db: null as Db | null }));

vi.mock('@tightlog/worker-utils/services/libsql', async importOriginal => ({
  ...(await importOriginal<object>()),
  createLibsqlDb: () => holder.db,
}));

const KEY = syncKey('d');

beforeEach(async () => {
  const migrated = await migratedDb();
  holder.db = migrated.db;
  await new SyncRepo(migrated.db).upsertRows('catches', await keyHashOf(KEY), [
    catchRow('late', 100),
    catchRow('early', 200),
  ]);
});

const pullBodySchema = z.object({
  items: z.array(z.object({ id: z.string(), updatedAt: z.number() })),
  nextSince: z.number().nullable().optional(),
  cursor: z.number().optional(),
  hasMore: z.boolean().optional(),
});

async function pull(query: string) {
  const response = await callSync(
    syncRequest(`/v1/sync/catches?${query}`, { key: KEY, method: 'GET' }),
    testEnv(),
  );
  expect(response.status).toBe(200);
  const { items, ...cursors } = pullBodySchema.parse(await response.json());
  return {
    items: items.map(({ id, updatedAt }) => ({ id, updatedAt })),
    ...cursors,
  };
}

describe('GET /v1/sync/:table', () => {
  test('an after cursor pages by server sequence', async () => {
    expect(await pull('after=1')).toEqual({
      items: [{ id: 'early', updatedAt: 200 }],
      cursor: 2,
      hasMore: false,
    });
  });

  test('an older build that sends since still gets the stamp page', async () => {
    expect(await pull('since=100')).toEqual({
      items: [{ id: 'early', updatedAt: 200 }],
      nextSince: null,
    });
  });
});
