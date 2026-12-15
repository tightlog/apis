import type { WorkerEnv } from '@tightlog/worker-utils/worker';

export interface Env extends WorkerEnv {
  MCP_SECRET?: string;
  MCP_RATE_LIMITER?: RateLimit;
}
