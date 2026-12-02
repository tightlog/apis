import type { Gate } from '@tightlog/worker-utils/request/router';
import {
  clientKey,
  enforceRateLimit,
} from '@tightlog/worker-utils/request/rate-limit';
import { sha256HexOfText } from '@tightlog/worker-utils/utils/sha256';
import { extractSyncKey } from '../auth';
import { syncError } from '../errors';
import type { Env } from '../types';

export interface SyncCaller {
  token: string;
  keyHash: string;
}

export function syncCaller(
  limiter: (env: Env) => RateLimit | undefined,
): Gate<Env, SyncCaller> {
  return async ({ request, env }) => {
    await enforceRateLimit(env.SYNC_IP_RATE_LIMITER, clientKey(request));

    const token = extractSyncKey(request);
    if (!token) {
      throw syncError('unauthorized');
    }

    const keyHash = await sha256HexOfText(token);
    await enforceRateLimit(limiter(env), keyHash);
    return { token, keyHash };
  };
}
