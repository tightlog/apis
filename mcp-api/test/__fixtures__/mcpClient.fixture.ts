import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { MCP_SECRET_HEADER, toolResultValue } from '../../src/shared';
import type { ToolTextResult } from '../../src/shared';
import handler from '../../src/index';
import { callWorker } from '@tightlog/worker-utils/testing';
import { mcpTestEnv } from './env.fixture';

export const TEST_MCP_SECRET = 'test-mcp-secret';

const env = mcpTestEnv({ MCP_SECRET: TEST_MCP_SECRET });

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
