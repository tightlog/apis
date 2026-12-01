import { openApiDocument } from '@tightlog/worker-utils/request/openapi/openapi';
import type {
  ApiRoute,
  OpenApiDocument,
} from '@tightlog/worker-utils/request/openapi/openapi';

const ROUTES: ApiRoute[] = [
  {
    method: 'POST',
    path: '/mcp',
    summary: 'MCP JSON-RPC request',
    auth: [],
  },
  {
    method: 'GET',
    path: '/mcp',
    summary: 'MCP stream',
    auth: [],
  },
  { method: 'DELETE', path: '/mcp', summary: 'End an MCP session', auth: [] },
];

export const mcpRoutes: readonly ApiRoute[] = ROUTES;

export function mcpOpenApi(): OpenApiDocument {
  return openApiDocument(
    {
      title: 'Tightlog MCP API',
      version: '1',
      description:
        'Conditions tools over MCP. Only reachable through the ai-api service binding.',
    },
    {},
    ROUTES,
  );
}
