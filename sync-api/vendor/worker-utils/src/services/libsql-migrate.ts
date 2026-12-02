import type { Client } from '@libsql/client';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';

const appliedRow = z.object({ name: z.string() });

export function migrationStatements(sql: string): string[] {
  return sql
    .replaceAll(/--[^\n]*/g, '')
    .split(';')
    .map(statement => statement.trim())
    .filter(Boolean);
}

function migrationFiles(dir: string): string[] {
  const files = readdirSync(dir)
    .filter(name => name.endsWith('.sql'))
    .sort();
  if (files.length === 0) {
    throw new Error(`no .sql migrations found in ${dir}`);
  }

  return files;
}

export async function applyMigrations(
  client: Client,
  dir: string,
  log: (line: string) => void = () => {},
): Promise<number> {
  await client.execute(
    `CREATE TABLE IF NOT EXISTS _migrations (
       name TEXT PRIMARY KEY,
       applied_at TEXT NOT NULL DEFAULT (datetime('now'))
     )`,
  );
  const applied = new Set(
    (await client.execute('SELECT name FROM _migrations')).rows.map(
      row => appliedRow.parse(row).name,
    ),
  );

  let count = 0;
  for (const file of migrationFiles(dir)) {
    if (applied.has(file)) {
      log(`skipping ${file} (already applied)`);
      continue;
    }

    await client.batch(
      [
        ...migrationStatements(readFileSync(join(dir, file), 'utf8')),
        { sql: 'INSERT INTO _migrations (name) VALUES (?)', args: [file] },
      ],
      'write',
    );
    log(`applied ${file}`);
    count += 1;
  }

  return count;
}
