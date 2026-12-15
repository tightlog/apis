import { createClient } from '@libsql/client';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { ATTEST_SCHEMA, ATTEST_TABLES } from '@tightlog/worker-utils/attest';
import { applyMigrations, tableSchema } from '@tightlog/worker-utils/migrate';

describe('attest tables', () => {
  test('the migrations declare the worker-utils attest schema', async () => {
    const migrated = createClient({ url: ':memory:' });
    await applyMigrations(
      migrated,
      join(import.meta.dirname, '..', 'migrations'),
    );
    const reference = createClient({ url: ':memory:' });
    await reference.batch([...ATTEST_SCHEMA], 'write');

    expect(await tableSchema(migrated, ATTEST_TABLES)).toEqual(
      await tableSchema(reference, ATTEST_TABLES),
    );
  });
});
