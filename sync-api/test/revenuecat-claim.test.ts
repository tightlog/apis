import type { Client } from '@libsql/client';
import { beforeEach, describe, expect, test } from 'vitest';
import type { Db } from '@tightlog/worker-utils/sql';
import { syncRepositories } from './__fixtures__/syncRepositories.fixture';
import type { SyncRepositories } from './__fixtures__/syncRepositories.fixture';
import { syncDb } from './__fixtures__/syncRequest.fixture';

const RC = '$RCAnonymousID:8f3c2b1a4d5e6f708192a3b4c5d6e7f8';

let client: Client;
let db: Db;
let repo: SyncRepositories;

beforeEach(async () => {
  ({ client, db } = await syncDb());
  repo = syncRepositories(db);
});

async function addUser(id: string): Promise<void> {
  await client.execute({
    sql: 'INSERT INTO users (id, key_hash) VALUES (?, ?)',
    args: [id, id],
  });
}

describe('claimRevenueCatId', () => {
  test('the customer still points at the original logbook after a reinstall', async () => {
    await addUser('H1');
    await repo.identities.claimRevenueCatId('H1', RC);
    await addUser('H2');
    await repo.identities.claimRevenueCatId('H2', RC);

    const owner = await repo.identities.getUserByRevenueCatId(RC);
    expect(owner?.id).toBe('H1');
  });

  test('re-claiming for the same identity is idempotent', async () => {
    await addUser('H1');
    await repo.identities.claimRevenueCatId('H1', RC);
    await repo.identities.claimRevenueCatId('H1', RC);

    const owner = await repo.identities.getUserByRevenueCatId(RC);
    expect(owner?.id).toBe('H1');
  });

  test('an identity with no prior claim still takes a free customer', async () => {
    await addUser('H1');
    await addUser('H2');
    await repo.identities.claimRevenueCatId('H1', RC);
    await repo.identities.claimRevenueCatId(
      'H2',
      '$RCAnonymousID:0000000000000000',
    );

    expect((await repo.identities.getUserByRevenueCatId(RC))?.id).toBe('H1');

    expect(
      (
        await repo.identities.getUserByRevenueCatId(
          '$RCAnonymousID:0000000000000000',
        )
      )?.id,
    ).toBe('H2');
  });
});
