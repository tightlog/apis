import { expect, test } from 'vitest';
import type { Env } from '../src/env';
import handler from '../src/routes';
import openApiBefore from './fixtures/openapi.json';
import { callWorker, testEnv } from '@tightlog/worker-utils/testing';

const env = testEnv<Env>({ DOCS_BASIC_AUTH: 'docs:pass' });

test('the route table keeps every method, path and security', () => {
  expect(
    handler.endpoints.map(({ route, security }) => ({
      route,
      security: security.map(requirement => requirement.name),
    })),
  ).toEqual([
    { route: 'POST /mcp', security: ['mcpSecret'] },
    { route: 'GET /mcp', security: ['mcpSecret'] },
    { route: 'DELETE /mcp', security: ['mcpSecret'] },
  ]);
});

test('/openapi.json serves the same document as before the pipeline move', async () => {
  const response = await callWorker(
    handler,
    new Request('https://mcp.test/openapi.json', {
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
      Object.keys(operations).map(verb => `${verb.toUpperCase()} ${path}`),
  );

  expect(documented.sort()).toEqual(
    handler.endpoints.map(({ route }) => route).sort(),
  );
});
