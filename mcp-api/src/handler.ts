import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import type {
  RouteHandler,
  RouteTable,
} from '@tightlog/worker-utils/request/router';
import { endpoint } from '@tightlog/worker-utils/request/router';
import { defineWorker } from '@tightlog/worker-utils/worker/define';
import type { WorkerBaseEnv } from '@tightlog/worker-utils/worker/fetch';
import { mcpOpenApi } from './openapi';
import { createServer } from './server';

const handleMcp: RouteHandler<WorkerBaseEnv> = async ({ request }) => {
  const transport = new WebStandardStreamableHTTPServerTransport({
    enableJsonResponse: true,
  });
  await createServer().connect(transport);
  return transport.handleRequest(request);
};

export const routes: RouteTable<WorkerBaseEnv> = [
  endpoint('GET /mcp', handleMcp),
  endpoint('POST /mcp', handleMcp),
  endpoint('DELETE /mcp', handleMcp),
];

export const handler = defineWorker<WorkerBaseEnv>({
  name: 'mcp',
  routes,
  openapi: mcpOpenApi,
});
