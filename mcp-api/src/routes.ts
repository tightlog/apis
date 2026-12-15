import { noBody } from '@tightlog/worker-utils/api';
import { endpoint, serviceCaller, worker } from './api';
import { handleMcp } from './tools/handler';

export const routes = [
  endpoint('POST /mcp', {
    auth: serviceCaller,
    body: noBody(),
    docs: { summary: 'MCP JSON-RPC request' },
    handle: handleMcp,
  }),
  endpoint('GET /mcp', {
    auth: serviceCaller,
    body: noBody(),
    docs: { summary: 'MCP stream' },
    handle: handleMcp,
  }),
  endpoint('DELETE /mcp', {
    auth: serviceCaller,
    body: noBody(),
    docs: { summary: 'End an MCP session' },
    handle: handleMcp,
  }),
];

export default worker({
  routes,
  docs: {
    title: 'Tightlog MCP API',
    version: '1',
    description:
      'Conditions tools over MCP. Only reachable through the ai-api service binding.',
  },
});
