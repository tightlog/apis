import type { EnvCheck, SecretsOf } from '@tightlog/worker-utils/config';
import type config from '../worker.config';
import type { Env } from '../src/env';

export const envCheck: EnvCheck<Cloudflare.Env, Env> = true;

export const secretsCheck: EnvCheck<SecretsOf<typeof config>, Env> = true;
