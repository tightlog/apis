import { openApiDocument } from '@tightlog/worker-utils/request/openapi/openapi';
import { MCP_SECRET_HEADER } from './http';
import type {
  ApiRoute,
  OpenApiDocument,
} from '@tightlog/worker-utils/request/openapi/openapi';

const ROUTES: ApiRoute[] = [
  {
    method: 'POST',
    path: '/mcp',
    summary: 'MCP JSON-RPC request',
    auth: ['mcpSecret'],
  },
  {
    method: 'GET',
    path: '/mcp',
    summary: 'MCP stream',
    auth: ['mcpSecret'],
  },
  {
    method: 'DELETE',
    path: '/mcp',
    summary: 'End an MCP session',
    auth: ['mcpSecret'],
  },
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
    {
      mcpSecret: {
        type: 'apiKey',
        in: 'header',
        name: MCP_SECRET_HEADER,
        description:
          'The shared secret that only the ai-api service binding sends.',
      },
    },
    ROUTES,
  );
}
