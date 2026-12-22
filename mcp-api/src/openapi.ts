import { openApiDocument } from '@tightlog/worker-utils/openapi';
import { statuses } from './errors';
import type { ApiRoute, OpenApiDocument } from '@tightlog/worker-utils/openapi';
import { routeParts } from '@tightlog/common/route';
import { MCP_SECRET_SECURITY, mcpSecretScheme } from './auth/service-caller';
import { mcpRoutes } from './shared';

export const apiRoutes: readonly ApiRoute[] = [
  {
    ...routeParts(mcpRoutes.call),
    summary: 'MCP JSON-RPC request',
    auth: [MCP_SECRET_SECURITY],
  },
  {
    ...routeParts(mcpRoutes.stream),
    summary: 'MCP stream',
    auth: [MCP_SECRET_SECURITY],
  },
  {
    ...routeParts(mcpRoutes.close),
    summary: 'End an MCP session',
    auth: [MCP_SECRET_SECURITY],
  },
];

export function openapi(): OpenApiDocument {
  return openApiDocument({
    info: {
      title: 'Tightlog MCP API',
      version: '1',
      description:
        'Conditions tools over MCP. Only reachable through the ai-api service binding.',
    },
    securitySchemes: { [MCP_SECRET_SECURITY]: mcpSecretScheme },
    routes: apiRoutes,
    statuses,
  });
}
