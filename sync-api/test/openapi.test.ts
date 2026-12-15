import { expect, test } from 'vitest';
import { callWorker, testEnv } from '@tightlog/worker-utils/testing';
import type { Env } from '../src/env';
import handler from '../src/routes';
import openApiBefore from './fixtures/openapi.json';

const env = testEnv<Env>({ DOCS_BASIC_AUTH: 'docs:pass' });

test('the route table keeps every method, path and security', () => {
  expect(
    handler.endpoints.map(({ route, security }) => ({
      route,
      security: security.map(requirement => requirement.name),
    })),
  ).toEqual([
    { route: 'POST /attest/challenge', security: [] },
    { route: 'POST /attest/register', security: [] },
    { route: 'POST /v1/sync/register', security: ['syncKey'] },
    { route: 'POST /v1/sync/adopt-purchase', security: ['syncKey', 'attest'] },
    { route: 'GET /v1/sync/identity', security: ['syncKey'] },
    { route: 'POST /v1/sync/escrow-key', security: ['syncKey'] },
    { route: 'DELETE /v1/sync/escrow-key', security: ['syncKey'] },
    { route: 'GET /v1/sync/recovery-notices', security: ['syncKey'] },
    { route: 'POST /v1/sync/recovery-notices/ack', security: ['syncKey'] },
    { route: 'POST /v1/sync/media/status', security: ['syncKey'] },
    { route: 'PUT /v1/sync/media/:basename', security: ['syncKey'] },
    { route: 'GET /v1/sync/media/:basename', security: ['syncKey'] },
    { route: 'GET /v1/sync/digest', security: ['syncKey'] },
    { route: 'GET /v1/sync/:table', security: ['syncKey'] },
    { route: 'POST /v1/sync/:table', security: ['syncKey'] },
  ]);
});

test('/openapi.json serves the same document as before the pipeline move', async () => {
  const response = await callWorker(
    handler,
    new Request('https://sync.test/openapi.json', {
      headers: { authorization: `Basic ${btoa('docs:pass')}` },
    }),
    env,
  );

  expect(response.status).toBe(200);

  expect(await response.json()).toEqual(openApiBefore);
});

test('the OpenAPI document lists every route the Worker matches', () => {
  const document = handler.openapi?.();
  const documented = Object.entries(document?.paths ?? {}).flatMap(
    ([path, operations]) =>
      Object.keys(operations).map(
        verb => `${verb.toUpperCase()} ${path.replaceAll(/\{(\w+)\}/g, ':$1')}`,
      ),
  );

  expect(documented.sort()).toEqual(
    handler.endpoints.map(({ route }) => route).sort(),
  );
});
