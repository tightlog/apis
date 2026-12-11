import type { EnvCheck } from '@tightlog/worker-utils/types/env-check';
import type { McpEnv } from '../src/types';

export const envCheck: EnvCheck<Cloudflare.Env, McpEnv> = true;
