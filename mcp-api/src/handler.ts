import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { enforceRateLimit } from '@tightlog/worker-utils/request/rate-limit';
import type {
  Gate,
  RouteHandler,
  RouteTable,
} from '@tightlog/worker-utils/request/router';
import { endpoint, withGate } from '@tightlog/worker-utils/request/router';
import { requireSecret } from '@tightlog/worker-utils/request/secret';
import { defineWorker } from '@tightlog/worker-utils/worker/define';
import { MCP_SECRET_HEADER } from './http';
import { mcpOpenApi } from './openapi';
import { createServer } from './server';
import type { McpEnv } from './types';

const RATE_LIMIT_KEY = 'mcp';

const serviceCaller: Gate<McpEnv, void> = async ({ request, env }) => {
  await requireSecret(request, MCP_SECRET_HEADER, env.MCP_SECRET);
  await enforceRateLimit(env.MCP_RATE_LIMITER, RATE_LIMIT_KEY);
};

const handleMcp: RouteHandler<McpEnv> = withGate(
  serviceCaller,
  async ({ request }) => {
    const transport = new WebStandardStreamableHTTPServerTransport({
      enableJsonResponse: true,
    });
    await createServer().connect(transport);
    return transport.handleRequest(request);
  },
);

export const routes: RouteTable<McpEnv> = [
  endpoint('GET /mcp', handleMcp),
  endpoint('POST /mcp', handleMcp),
  endpoint('DELETE /mcp', handleMcp),
];

export const handler = defineWorker<McpEnv>({
  name: 'mcp',
  routes,
  openapi: mcpOpenApi,
});
