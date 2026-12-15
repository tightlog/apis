import type { AttestHandshakeEnv } from '@tightlog/worker-utils/attest';
import type { ClerkEnv } from '@tightlog/worker-utils/clerk';
import type { LibsqlEnv } from '@tightlog/worker-utils/sql';
import type { RevenueCatEnv } from '@tightlog/worker-utils/revenuecat';
import type { WorkerEnv } from '@tightlog/worker-utils/worker';

export interface Env
  extends AttestHandshakeEnv, ClerkEnv, LibsqlEnv, RevenueCatEnv, WorkerEnv {
  SYNC_RATE_LIMITER?: RateLimit;
  SYNC_IP_RATE_LIMITER?: RateLimit;
  MEDIA_RATE_LIMITER?: RateLimit;
  ADOPT_RATE_LIMITER?: RateLimit;
  MEDIA?: R2Bucket;
  E2E_REVENUECAT_APP_USER_ID?: string;
  KEY_ESCROW_SECRET?: string;
}
