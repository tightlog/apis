import { createClient } from '@libsql/client';
import { libsqlDb } from '@tightlog/worker-utils/services/libsql';
import { applyMigrations } from '@tightlog/worker-utils/services/libsql-migrate';
import { copyFileSync, mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, test } from 'vitest';
import { PULL_PAGE_SIZE, SyncRepo } from '../src/repo';
import { syncRowFromDb } from '../src/tables';
import { catchRow } from './__fixtures__/catchRow.fixture';
import { migratedDb } from './sqlite-db';

const KEY = 'a'.repeat(64);
const OTHER_KEY = 'b'.repeat(64);
const MIGRATIONS = join(import.meta.dirname, '..', 'migrations');

let repo: SyncRepo;

beforeEach(async () => {
  const { db } = await migratedDb();
  repo = new SyncRepo(db);
});

async function pullAll(
  after: number,
): Promise<{ ids: string[]; cursor: number; pages: number }> {
  const ids: string[] = [];
  let cursor = after;
  let pages = 0;
  for (;;) {
    const page = await repo.listAfter('catches', KEY, cursor);
    pages += 1;
    ids.push(...page.rows.map(row => syncRowFromDb('catches', row).id));
    cursor = page.cursor;
    if (!page.hasMore) {
      return { ids, cursor, pages };
    }
  }
}

describe('SyncRepo.listAfter', () => {
  test('a row pushed late with an older stamp reaches a device whose cursor is past that stamp', async () => {
    await repo.upsertRows('catches', KEY, [catchRow('b1', 11_00)]);
    const { cursor } = await pullAll(0);

    await repo.upsertRows('catches', KEY, [catchRow('a1', 10_00)]);

    expect((await repo.listSince('catches', KEY, 11_00)).rows).toEqual([]);

    expect((await pullAll(cursor)).ids).toEqual(['a1']);
  });

  test('a row the server clamped to the cursor stamp still arrives', async () => {
    await repo.upsertRows('catches', KEY, [catchRow('first', 5_000)]);
    const { cursor } = await pullAll(0);

    await repo.upsertRows('catches', KEY, [catchRow('second', 5_000)]);

    expect((await pullAll(cursor)).ids).toEqual(['second']);
  });

  test('pages through more than 2,000 rows with one stamp, where the stamp cursor overflows', async () => {
    const stamp = 1_787_000_000_000;
    const count = 2_500;
    const rows = Array.from({ length: count }, (_, i) =>
      catchRow(`undo-${String(i).padStart(4, '0')}`, stamp),
    );
    for (let i = 0; i < rows.length; i += 500) {
      await repo.upsertRows('catches', KEY, rows.slice(i, i + 500));
    }

    const overflow: unknown = await repo
      .listSince('catches', KEY, 0)
      .catch((error: unknown) => error);
    expect(overflow instanceof Error ? overflow.message : overflow).toBe(
      'sync_boundary_overflow',
    );

    const { ids, pages } = await pullAll(0);

    expect(new Set(ids).size).toBe(count);

    expect(pages).toBe(Math.ceil(count / PULL_PAGE_SIZE));
  });

  test('an edit moves a row past the cursor, and a rejected older push does not', async () => {
    await repo.upsertRows('catches', KEY, [
      catchRow('kept', 100),
      catchRow('edited', 100),
    ]);
    const { cursor } = await pullAll(0);

    await repo.upsertRows('catches', KEY, [
      catchRow('kept', 50, { species: 'Bream' }),
      catchRow('edited', 200, { species: 'Roach' }),
    ]);

    expect((await pullAll(cursor)).ids).toEqual(['edited']);
  });

  test('keeps each user to their own rows and returns the input cursor on an empty page', async () => {
    await repo.upsertRows('catches', OTHER_KEY, [catchRow('theirs', 100)]);

    const page = await repo.listAfter('catches', KEY, 7);

    expect(page).toEqual({ rows: [], cursor: 7, hasMore: false });
  });

  test('rows stored before the sequence migration are pulled from cursor 0', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sync-seq-'));
    const files = readdirSync(MIGRATIONS).filter(file => file.endsWith('.sql'));
    for (const file of files.filter(name => name < '0029')) {
      copyFileSync(join(MIGRATIONS, file), join(dir, file));
    }

    const client = createClient({ url: ':memory:' });
    await applyMigrations(client, dir);
    await client.execute({
      sql: 'INSERT INTO users (id, key_hash) VALUES (?, ?)',
      args: ['user-1', KEY],
    });
    for (const id of ['old-1', 'old-2']) {
      await client.execute({
        sql: `INSERT INTO catches (user_id, id, updated_at_ms) VALUES ('user-1', ?, 100)`,
        args: [id],
      });
    }

    for (const file of files.filter(name => name >= '0029')) {
      copyFileSync(join(MIGRATIONS, file), join(dir, file));
    }

    await applyMigrations(client, dir);
    repo = new SyncRepo(libsqlDb(client));
    const before = await pullAll(0);
    await repo.upsertRows('catches', KEY, [catchRow('new', 50)]);

    expect({
      before: before.ids,
      after: (await pullAll(before.cursor)).ids,
    }).toEqual({ before: ['old-1', 'old-2'], after: ['new'] });
  });
});
