import {
  createApi,
  enforceRateLimit,
  requireSecret,
} from '@tightlog/worker-utils/api';
import type { CommonErrorCode } from '@tightlog/worker-utils/contract';
import type { Env } from './env';
import { MCP_SECRET_HEADER } from './http';

export const { endpoint, gate, statuses, worker } = createApi<
  Env,
  CommonErrorCode
>({
  name: 'mcp',
  errors: {},
});

const RATE_LIMIT_KEY = 'mcp';

export const serviceCaller = gate(
  {
    name: 'mcpSecret',
    scheme: {
      type: 'apiKey',
      in: 'header',
      name: MCP_SECRET_HEADER,
      description:
        'The shared secret that only the ai-api service binding sends.',
    },
  },
  async ({ request, env }) => {
    await requireSecret(request, MCP_SECRET_HEADER, env.MCP_SECRET);
    await enforceRateLimit(env.MCP_RATE_LIMITER, RATE_LIMIT_KEY);
  },
);
