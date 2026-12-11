import type { WorkerBaseEnv } from '@tightlog/worker-utils/worker/fetch';

export interface McpEnv extends WorkerBaseEnv {
  MCP_SECRET?: string;
  MCP_RATE_LIMITER?: RateLimit;
}
