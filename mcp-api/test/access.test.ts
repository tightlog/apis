import { describe, expect, test } from 'vitest';
import { MCP_SECRET_HEADER } from '../src/http';
import { handler } from '../src/handler';
import type { McpEnv } from '../src/types';
import { TEST_MCP_SECRET } from './__fixtures__/mcpClient.fixture';

const ctx = {} as ExecutionContext;

const listTools = JSON.stringify({
  jsonrpc: '2.0',
  id: 1,
  method: 'tools/list',
});

function mcpRequest(headers: Record<string, string> = {}): Request {
  return new Request('https://mcp.test/mcp', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      ...headers,
    },
    body: listTools,
  });
}

function limiter(allowed: number): { limiter: RateLimit; keys: string[] } {
  const keys: string[] = [];
  return {
    keys,
    limiter: {
      limit: ({ key }) => {
        keys.push(key);
        return Promise.resolve({ success: keys.length <= allowed });
      },
    },
  };
}

function env(overrides: Partial<McpEnv> = {}): McpEnv {
  return {
    SENTRY_ENVIRONMENT: 'test',
    MCP_SECRET: TEST_MCP_SECRET,
    ...overrides,
  };
}

const noSecret: McpEnv = { SENTRY_ENVIRONMENT: 'test' };

async function status(request: Request, workerEnv: McpEnv): Promise<number> {
  return (await handler.fetch(request, workerEnv, ctx)).status;
}

describe('access to /mcp', () => {
  test('a request without the shared secret is refused', async () => {
    expect(await status(mcpRequest(), env())).toBe(401);
  });

  test('a request with the wrong secret is refused', async () => {
    expect(
      await status(mcpRequest({ [MCP_SECRET_HEADER]: 'guess' }), env()),
    ).toBe(401);
  });

  test('a Worker with no secret set refuses every request', async () => {
    expect(
      await status(
        mcpRequest({ [MCP_SECRET_HEADER]: TEST_MCP_SECRET }),
        noSecret,
      ),
    ).toBe(401);
  });

  test('the rate limit stops a loop of calls after the limit', async () => {
    const { limiter: MCP_RATE_LIMITER, keys } = limiter(2);
    const workerEnv = env({ MCP_RATE_LIMITER });
    const results: number[] = [];
    for (let call = 0; call < 3; call += 1) {
      results.push(
        await status(
          mcpRequest({ [MCP_SECRET_HEADER]: TEST_MCP_SECRET }),
          workerEnv,
        ),
      );
    }

    expect({ results, keys: keys.length }).toEqual({
      results: [200, 200, 429],
      keys: 3,
    });
  });

  test('a refused secret does not use the rate limit', async () => {
    const { limiter: MCP_RATE_LIMITER, keys } = limiter(1);

    await status(mcpRequest(), env({ MCP_RATE_LIMITER }));

    expect(keys).toEqual([]);
  });
});
