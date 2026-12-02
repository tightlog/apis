import type { Client } from '@libsql/client';
import { createClient } from '@libsql/client';
import { libsqlDb } from '@tightlog/worker-utils/services/libsql';
import type { Db } from '@tightlog/worker-utils/services/libsql';
import { applyMigrations } from '@tightlog/worker-utils/services/libsql-migrate';
import { join } from 'node:path';

export async function migratedDb(): Promise<{ client: Client; db: Db }> {
  const client = createClient({ url: ':memory:' });
  await applyMigrations(client, join(import.meta.dirname, '..', 'migrations'));
  return { client, db: libsqlDb(client) };
}
