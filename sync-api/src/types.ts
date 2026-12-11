import type { AttestHandshakeEnv } from '@tightlog/worker-utils/attest/gate';
import type { EpochMs, IsoInstant } from './http';
import type { ClerkEnv } from '@tightlog/worker-utils/services/clerk';
import type { LibsqlEnv } from '@tightlog/worker-utils/services/libsql';
import type { RevenueCatEnv } from '@tightlog/worker-utils/services/revenuecat';
import type { WorkerBaseEnv } from '@tightlog/worker-utils/worker/fetch';

export interface Env
  extends
    AttestHandshakeEnv,
    ClerkEnv,
    LibsqlEnv,
    RevenueCatEnv,
    WorkerBaseEnv {
  SYNC_RATE_LIMITER?: RateLimit;
  SYNC_IP_RATE_LIMITER?: RateLimit;
  MEDIA_RATE_LIMITER?: RateLimit;
  ADOPT_RATE_LIMITER?: RateLimit;
  MEDIA?: R2Bucket;
  E2E_REVENUECAT_APP_USER_ID?: string;
  KEY_ESCROW_SECRET?: string;
}

export interface SyncUser {
  id: string;
  keyHash: string;
  clerkUserId: string | null;
  revenueCatAppUserId: string | null;
  email: string | null;
  accountName: string | null;
  anglerName: string | null;
  createdAt: string;
  lastSyncedAt: string | null;
  keyEscrow: string | null;
}

export interface SyncRow extends Record<
  string,
  string | number | boolean | null
> {
  id: string;
  updatedAt: EpochMs;
  deletedAt: IsoInstant | null;
}
