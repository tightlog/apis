import { join } from 'node:path';
import { createClient } from '@libsql/client';
import { applyMigrations } from '@tightlog/worker-utils/services/libsql-migrate';

const url = process.env.TURSO_DATABASE_URL;
const authToken = process.env.TURSO_AUTH_TOKEN;

if (!url) {
  console.error('error: TURSO_DATABASE_URL is not set');
  process.exit(1);
}

const client = createClient(
  authToken === undefined ? { url } : { url, authToken },
);

const count = await applyMigrations(
  client,
  join(import.meta.dirname, '..', 'migrations'),
  line => console.log(line),
);

console.log(`applied ${count} new migration(s) to ${url}`);
