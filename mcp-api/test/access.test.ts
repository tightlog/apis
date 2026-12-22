import { mcpTestEnv } from './__fixtures__/env.fixture';
import { describe, expect, test } from 'vitest';
import handler from '../src/index';
import type { Env } from '../src/env';
import { callWorker, fakeRateLimiter } from '@tightlog/worker-utils/testing';
import { TEST_MCP_SECRET } from './__fixtures__/mcpClient.fixture';

const LIST_TOOLS = JSON.stringify({
  jsonrpc: '2.0',
  id: 1,
  method: 'tools/list',
});

const MCP_HEADERS = {
  'content-type': 'application/json',
  accept: 'application/json, text/event-stream',
};

function env(overrides: Partial<Env> = {}): Env {
  return mcpTestEnv({ MCP_SECRET: TEST_MCP_SECRET, ...overrides });
}

describe('POST /mcp', () => {
  test('200: the rate limit is keyed on the one caller', async () => {
    const limiter = fakeRateLimiter();

    const response = await callWorker(
      handler,
      new Request('https://mcp.test/mcp', {
        method: 'POST',
        headers: { ...MCP_HEADERS, 'x-mcp-secret': TEST_MCP_SECRET },
        body: LIST_TOOLS,
      }),
      env({ MCP_RATE_LIMITER: limiter }),
    );

    expect(response.status).toBe(200);

    expect(limiter.keys).toEqual(['mcp']);
  });

  test('401: no secret', async () => {
    const response = await callWorker(
      handler,
      new Request('https://mcp.test/mcp', {
        method: 'POST',
        headers: MCP_HEADERS,
        body: LIST_TOOLS,
      }),
      env(),
    );

    expect(response.status).toBe(401);

    expect(await response.json()).toEqual({ error: 'unauthorized' });
  });

  test('401: a wrong secret', async () => {
    const limiter = fakeRateLimiter();

    const response = await callWorker(
      handler,
      new Request('https://mcp.test/mcp', {
        method: 'POST',
        headers: { ...MCP_HEADERS, 'x-mcp-secret': 'guess' },
        body: LIST_TOOLS,
      }),
      env({ MCP_RATE_LIMITER: limiter }),
    );

    expect(response.status).toBe(401);

    expect(limiter.keys).toEqual([]);
  });

  test('429: a caller over the rate limit', async () => {
    const response = await callWorker(
      handler,
      new Request('https://mcp.test/mcp', {
        method: 'POST',
        headers: { ...MCP_HEADERS, 'x-mcp-secret': TEST_MCP_SECRET },
        body: LIST_TOOLS,
      }),
      env({ MCP_RATE_LIMITER: fakeRateLimiter({ allow: false }) }),
    );

    expect(response.status).toBe(429);

    expect(await response.json()).toEqual({ error: 'rate_limited' });
  });
});

describe('POST /mcp, without MCP_SECRET', () => {
  test('503: the secret the caller sends', async () => {
    const response = await callWorker(
      handler,
      new Request('https://mcp.test/mcp', {
        method: 'POST',
        headers: { ...MCP_HEADERS, 'x-mcp-secret': TEST_MCP_SECRET },
        body: LIST_TOOLS,
      }),
      mcpTestEnv(),
    );

    expect(response.status).toBe(503);

    expect(await response.json()).toEqual({ error: 'not_configured' });
  });
});

describe('GET /mcp', () => {
  test('200: an event stream', async () => {
    const response = await callWorker(
      handler,
      new Request('https://mcp.test/mcp', {
        method: 'GET',
        headers: {
          accept: 'text/event-stream',
          'x-mcp-secret': TEST_MCP_SECRET,
        },
      }),
      env(),
    );
    await response.body?.cancel();

    expect(response.status).toBe(200);

    expect(response.headers.get('content-type')).toEqual('text/event-stream');
  });
});

describe('DELETE /mcp', () => {
  test('200: a stateless server has no session to end', async () => {
    const response = await callWorker(
      handler,
      new Request('https://mcp.test/mcp', {
        method: 'DELETE',
        headers: { 'x-mcp-secret': TEST_MCP_SECRET },
      }),
      env(),
    );

    expect(response.status).toBe(200);

    expect(await response.text()).toEqual('');
  });
});

describe('PUT /mcp', () => {
  test('404: a method the API does not serve', async () => {
    const response = await callWorker(
      handler,
      new Request('https://mcp.test/mcp', {
        method: 'PUT',
        headers: { 'x-mcp-secret': TEST_MCP_SECRET },
      }),
      env(),
    );

    expect(response.status).toBe(404);

    expect(await response.json()).toEqual({ error: 'not_found' });
  });
});
