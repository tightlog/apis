import { attestRequest } from '@tightlog/worker-utils/attest/gate';
import { tursoAttestStoreFor } from '@tightlog/worker-utils/attest/turso';
import { enforceRateLimit } from '@tightlog/worker-utils/request/rate-limit';
import type { RouteContext } from '@tightlog/worker-utils/request/router';
import { createLibsqlDb } from '@tightlog/worker-utils/services/libsql';
import { syncBody } from '../../body';
import { metaBodyLimit } from '../../constants/body-limits';
import { syncError } from '../../errors';
import { adoptPurchaseChallenge } from '../../http';
import { SyncRepo } from '../../repo';
import { revenueCatService } from '../../services/revenuecat-service';
import type { Env } from '../../types';
import type { SyncCaller } from '../../utils/authenticate';
import { adoptPurchaseSchema } from '../../validation/adopt';
import { adoptIdentity } from './adoptIdentity';

export async function handleAdoptPurchase(
  { request, env, route }: RouteContext<Env>,
  { keyHash }: SyncCaller,
): Promise<Response> {
  const { appUserId, storeTransactionId } = await syncBody(
    request,
    adoptPurchaseSchema,
    metaBodyLimit,
  );

  if (!appUserId) {
    throw syncError('app_user_id_required');
  }

  if (!storeTransactionId) {
    throw syncError('transaction_required');
  }

  const attested = await attestRequest({
    request,
    env,
    route,
    store: tursoAttestStoreFor(env),
    signed: adoptPurchaseChallenge(appUserId, keyHash),
  });

  if (attested instanceof Response) {
    return attested;
  }

  await enforceRateLimit(env.ADOPT_RATE_LIMITER, appUserId);
  await revenueCatService.verifyPurchaseIdentity(
    env,
    appUserId,
    storeTransactionId,
    Date.now(),
  );

  const repo = new SyncRepo(createLibsqlDb(env));
  const linked = await repo.getUserByRevenueCatId(appUserId);
  if (!linked) {
    throw syncError('no_linked_identity');
  }

  return adoptIdentity(repo, linked, keyHash);
}
