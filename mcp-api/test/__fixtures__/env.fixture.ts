import { fakeRateLimiter, testEnv } from '@tightlog/worker-utils/testing';
import type { EnvOverrides } from '@tightlog/worker-utils/testing';
import type { Env } from '../../src/env';

export function mcpTestEnv(overrides: EnvOverrides<Env> = {}): Env {
  return testEnv<Env>({ MCP_RATE_LIMITER: fakeRateLimiter(), ...overrides });
}
