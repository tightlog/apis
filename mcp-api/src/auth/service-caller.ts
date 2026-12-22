import {
  enforceRateLimit,
  requireSecret,
} from '@tightlog/worker-utils/request';
import { apiKeyHeader } from '@tightlog/worker-utils/openapi';
import type { SecurityScheme } from '@tightlog/worker-utils/openapi';
import type { RouteContext } from '@tightlog/worker-utils/router';
import type { Env } from '../env';
import { MCP_SECRET_HEADER } from '../shared';

const RATE_LIMIT_KEY = 'mcp';

export const MCP_SECRET_SECURITY = 'mcpSecret';

export const mcpSecretScheme: SecurityScheme = apiKeyHeader(
  MCP_SECRET_HEADER,
  'The shared secret that only the ai-api service binding sends.',
);

export async function requireServiceCaller({
  request,
  env,
}: RouteContext<Env>): Promise<void> {
  await requireSecret(request, MCP_SECRET_HEADER, env.MCP_SECRET);
  await enforceRateLimit(env.MCP_RATE_LIMITER, RATE_LIMIT_KEY);
}
