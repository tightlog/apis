import type { SecretsOf } from '@tightlog/worker-config';
import {
  fakeRateLimiter,
  testEnv,
  workerContractSuite,
} from '@tightlog/worker-utils/testing';
import type { EnvCheck } from '@tightlog/worker-utils/testing';
import { expect, test } from 'vitest';
import type config from '../worker.config';
import type { Env } from '../src/env';
import { statuses } from '../src/errors';
import handler from '../src/index';
import { apiRoutes } from '../src/openapi';
import { routes } from '../src/routes';

workerContractSuite({
  worker: handler,
  host: 'mcp.test',
  routes,
  apiRoutes,
  statuses,
  env: testEnv<Env>({
    MCP_SECRET: 'mcp-secret',
    MCP_RATE_LIMITER: fakeRateLimiter(),
  }),
  openApiFixture: './fixtures/openapi.json',
});

test('env.ts declares every binding and secret of the Worker config', () => {
  const checks: [
    EnvCheck<Cloudflare.Env, Env>,
    EnvCheck<SecretsOf<typeof config>, Env>,
  ] = [true, true];

  expect(checks).toEqual([true, true]);
});
