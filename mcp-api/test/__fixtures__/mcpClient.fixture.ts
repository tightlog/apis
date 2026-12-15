import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { MCP_SECRET_HEADER, toolResultValue } from '../../src/http';
import type { ToolTextResult } from '../../src/http';
import handler from '../../src/index';
import type { Env } from '../../src/env';
import { callWorker, testEnv } from '@tightlog/worker-utils/testing';

export const TEST_MCP_SECRET = 'test-mcp-secret';

const env = testEnv<Env>({ MCP_SECRET: TEST_MCP_SECRET });

export async function connectClient(): Promise<Client> {
  const client = new Client({ name: 'test', version: '0.0.0' });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(`https://mcp.test/mcp`), {
      fetch: (url, init) => {
        const request = new Request(url, init);
        request.headers.set(MCP_SECRET_HEADER, TEST_MCP_SECRET);
        return callWorker(handler, request, env);
      },
    }),
  );
  return client;
}

export function toolJson<T>(
  result: Awaited<ReturnType<Client['callTool']>>,
): T {
  // SAFETY: the caller names the tool's own return type.
  return toolResultValue(result as ToolTextResult) as T;
}
