import { createClient } from '@libsql/client';
import type { InStatement } from '@libsql/client';
import { join } from 'node:path';
import { expect } from 'vitest';
import { sha256HexOfText } from '@tightlog/common/encoding';
import { libsqlClientDb } from '@tightlog/worker-utils/sql';
import { callWorker, memoryDb, testEnv } from '@tightlog/worker-utils/testing';
import type { EnvOverrides, MemoryDb } from '@tightlog/worker-utils/testing';
import handler from '../../src/routes';
import type { Env } from '../../src/env';

export function syncKey(seed: string): string {
  return `logbook-key-${seed.repeat(64).slice(0, 64)}`;
}

export function keyHashOf(key: string): Promise<string> {
  return sha256HexOfText(key);
}

export function syncEnv(overrides: EnvOverrides<Env> = {}): Env {
  return testEnv<Env>({
    TURSO_DATABASE_URL: 'libsql://test',
    APP_ATTEST_ENV: 'development',
    ...overrides,
  });
}

async function migratedSnapshot(): Promise<InStatement[]> {
  const { client } = await memoryDb({
    migrations: join(import.meta.dirname, '..', '..', 'migrations'),
  });
  const schema = await client.execute(
    `SELECT type, name, sql FROM sqlite_master
       WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%'
       ORDER BY rowid`,
  );
  const statements: InStatement[] = schema.rows.flatMap(({ sql }) =>
    typeof sql === 'string' ? [sql] : [],
  );
  for (const { type, name: table } of schema.rows) {
    if (type !== 'table' || typeof table !== 'string') {
      continue;
    }

    const { columns, rows } = await client.execute(`SELECT * FROM ${table}`);
    statements.push(
      ...rows.map(values => ({
        sql: `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`,
        args: columns.map(column => values[column] ?? null),
      })),
    );
  }

  return statements;
}

let snapshot: Promise<InStatement[]> | undefined;

export async function syncDb(): Promise<MemoryDb> {
  snapshot ??= migratedSnapshot();
  const client = createClient({ url: ':memory:' });
  await client.batch(await snapshot, 'write');
  return { client, db: libsqlClientDb(client) };
}

export function syncRequest(
  path: string,
  init: {
    key: string;
    method?: string;
    body?: BodyInit;
    headers?: Record<string, string>;
  },
): Request {
  return new Request(`https://sync.test${path}`, {
    method: init.method ?? 'POST',
    body: init.body ?? null,
    headers: { authorization: `Bearer ${init.key}`, ...init.headers },
  });
}

export function jsonRequest(path: string, key: string, body: unknown): Request {
  const text = JSON.stringify(body);
  return syncRequest(path, {
    key,
    body: text,
    headers: {
      'content-type': 'application/json',
      'content-length': String(new TextEncoder().encode(text).byteLength),
    },
  });
}

export function callSync(request: Request, env: Env): Promise<Response> {
  return callWorker(handler, request, env);
}

export interface ClerkSession {
  pem: string;
  token: string;
}

function base64url(value: Uint8Array | string): string {
  return Buffer.from(value).toString('base64url');
}

export async function clerkSession(sub: string): Promise<ClerkSession> {
  const keys = await crypto.subtle.generateKey(
    {
      name: 'RSASSA-PKCS1-v1_5',
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: 'SHA-256',
    },
    true,
    ['sign', 'verify'],
  );
  if (!('publicKey' in keys)) {
    throw new Error('expected an RSA key pair');
  }

  const spki = await crypto.subtle.exportKey('spki', keys.publicKey);
  if (!(spki instanceof ArrayBuffer)) {
    throw new Error('expected DER key bytes');
  }

  const nowS = Math.floor(Date.now() / 1000);
  const head = base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = base64url(
    JSON.stringify({ sub, iat: nowS - 5, nbf: nowS - 5, exp: nowS + 3600 }),
  );
  const signature = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    keys.privateKey,
    new TextEncoder().encode(`${head}.${claims}`),
  );
  return {
    pem: `-----BEGIN PUBLIC KEY-----\n${Buffer.from(spki).toString('base64')}\n-----END PUBLIC KEY-----`,
    token: `${head}.${claims}.${base64url(new Uint8Array(signature))}`,
  };
}

export const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export const ISO_INSTANT = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/;

export function stringLike(pattern: RegExp): string {
  // SAFETY: an asymmetric matcher stands in for the string it matches.
  return expect.stringMatching(pattern) as string;
}
