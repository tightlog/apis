import { attestRoutes } from '@tightlog/worker-utils/attest/routes';
import { tursoAttestStoreFor } from '@tightlog/worker-utils/attest/turso';
import { endpoint, withGate } from '@tightlog/worker-utils/request/router';
import type { RouteTable } from '@tightlog/worker-utils/request/router';
import { createLibsqlDb } from '@tightlog/worker-utils/services/libsql';
import { defineWorker } from '@tightlog/worker-utils/worker/define';
import { scheduledWithMonitor } from '@tightlog/worker-utils/worker/fetch';
import { handleAdoptPurchase } from './handlers/adopt/handleAdoptPurchase';
import { handleEscrowKey } from './handlers/escrow/handleEscrowKey';
import { handleEscrowKeyDelete } from './handlers/escrow/handleEscrowKeyDelete';
import { handleIdentityProbe } from './handlers/identity/handleIdentityProbe';
import { handleMediaGet } from './handlers/media/handleMediaGet';
import { handleMediaPut } from './handlers/media/handleMediaPut';
import { handleMediaStatus } from './handlers/media/handleMediaStatus';
import { handleDigest } from './handlers/digest/handleDigest';
import { handlePull } from './handlers/pull/handlePull';
import { handlePush } from './handlers/push/handlePush';
import { handleRecoveryNoticesAck } from './handlers/recovery/handleRecoveryNoticesAck';
import { handleRecoveryNoticesPull } from './handlers/recovery/handleRecoveryNoticesPull';
import { handleRegister } from './handlers/register/handleRegister';
import { syncOpenApi } from './openapi';
import { SyncRepo } from './repo';
import { sweepUnreferencedMedia } from './scheduled/sweepUnreferencedMedia';
import type { Env } from './types';
import { requireSchemaVersion } from './schema';
import { syncCaller } from './utils/authenticate';

const synced = syncCaller(env => env.SYNC_RATE_LIMITER);

const currentSchema: typeof synced = route => {
  requireSchemaVersion(route.request);
  return synced(route);
};

const media = syncCaller(env => env.MEDIA_RATE_LIMITER);

const adopter = syncCaller(env => env.ADOPT_RATE_LIMITER);

export const routes: RouteTable<Env> = [
  ...attestRoutes<Env>({ store: tursoAttestStoreFor }),
  endpoint(
    'POST /v1/sync/register',
    withGate(synced, ({ request, env }, caller) =>
      handleRegister(request, env, caller),
    ),
  ),
  endpoint(
    'POST /v1/sync/adopt-purchase',
    withGate(adopter, handleAdoptPurchase),
  ),
  endpoint(
    'GET /v1/sync/identity',
    withGate(synced, ({ env }, caller) => handleIdentityProbe(env, caller)),
  ),
  endpoint(
    'POST /v1/sync/escrow-key',
    withGate(synced, ({ env }, caller) => handleEscrowKey(env, caller)),
  ),
  endpoint(
    'DELETE /v1/sync/escrow-key',
    withGate(synced, ({ env }, caller) => handleEscrowKeyDelete(env, caller)),
  ),
  endpoint(
    'GET /v1/sync/recovery-notices',
    withGate(synced, ({ env }, caller) =>
      handleRecoveryNoticesPull(env, caller),
    ),
  ),
  endpoint(
    'POST /v1/sync/recovery-notices/ack',
    withGate(synced, ({ request, env }, caller) =>
      handleRecoveryNoticesAck(request, env, caller),
    ),
  ),
  endpoint(
    'POST /v1/sync/media/status',
    withGate(media, ({ request, env }, caller) =>
      handleMediaStatus(request, env, caller),
    ),
  ),
  endpoint(
    'PUT /v1/sync/media/:basename',
    withGate(media, ({ request, env, params }, caller) =>
      handleMediaPut(request, env, caller, params.basename),
    ),
  ),
  endpoint(
    'GET /v1/sync/media/:basename',
    withGate(media, ({ request, env, params }, caller) =>
      handleMediaGet(request, env, caller, params.basename),
    ),
  ),
  endpoint(
    'GET /v1/sync/digest',
    withGate(currentSchema, ({ env }, caller) => handleDigest(env, caller)),
  ),
  endpoint(
    'GET /v1/sync/:table',
    withGate(currentSchema, ({ env, params, url }, caller) =>
      handlePull(env, caller, params.table, url),
    ),
  ),
  endpoint(
    'POST /v1/sync/:table',
    withGate(currentSchema, ({ request, env, params, ctx }, caller) =>
      handlePush(request, env, caller, params.table, ctx),
    ),
  ),
];

export const handler = defineWorker<Env>({
  name: 'sync',
  routes,
  openapi: syncOpenApi,
  scheduled: scheduledWithMonitor<Env>(
    'sync-media-sweep',
    async (controller, env) => {
      await sweepUnreferencedMedia(
        new SyncRepo(createLibsqlDb(env)),
        env.MEDIA,
        controller.scheduledTime,
      );
    },
    { checkinMargin: 10, maxRuntime: 15 },
  ),
});
