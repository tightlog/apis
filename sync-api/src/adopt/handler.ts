import type { HandlerInput } from '@tightlog/worker-utils/api';
import { enforceRateLimit } from '@tightlog/worker-utils/api';
import {
  requireAttestation,
  tursoAttestStoreFor,
} from '@tightlog/worker-utils/attest';
import type { z } from 'zod';
import { fail } from '../api';
import type { SyncCaller } from '../api';
import type { Env } from '../env';
import { adoptPurchaseChallenge } from '../http';
import type { AdoptPurchaseResponse } from '../http';
import { syncDb } from '../database/sync-db';
import { TursoIdentityRepository } from '../repositories/identity-repository';
import type {
  IdentityRepository,
  SyncUser,
} from '../repositories/interfaces/identity-repository';
import revenueCatService from '../services/revenuecat/revenuecat-service';
import type { adoptPurchaseSchema } from './schema';

async function adoptIdentity(
  identities: IdentityRepository,
  linked: SyncUser,
  keyHash: string,
): Promise<Response> {
  if (linked.keyHash === keyHash) {
    return Response.json({
      userId: linked.id,
    } satisfies AdoptPurchaseResponse);
  }

  const current = await identities.getOrCreateUser(keyHash);
  if (await identities.userHasData(current.id)) {
    return fail('existing_data');
  }

  await identities.rekeyUser(linked, keyHash, current.id);
  return Response.json({ userId: linked.id } satisfies AdoptPurchaseResponse);
}

export async function handleAdoptPurchase({
  request,
  env,
  route,
  auth: { keyHash },
  body: { appUserId, storeTransactionId },
}: HandlerInput<
  Env,
  'POST /v1/sync/adopt-purchase',
  SyncCaller,
  z.output<typeof adoptPurchaseSchema>
>): Promise<Response> {
  if (!appUserId) {
    return fail('app_user_id_required');
  }

  if (!storeTransactionId) {
    return fail('transaction_required');
  }

  await requireAttestation({
    request,
    env,
    route,
    store: tursoAttestStoreFor(env),
    signed: adoptPurchaseChallenge(appUserId, keyHash),
  });

  await enforceRateLimit(env.ADOPT_RATE_LIMITER, appUserId);
  await revenueCatService.verifyPurchaseIdentity(
    env,
    appUserId,
    storeTransactionId,
    Date.now(),
  );

  const identities: IdentityRepository = new TursoIdentityRepository(
    syncDb(env),
  );
  const linked = await identities.getUserByRevenueCatId(appUserId);
  if (!linked) {
    return fail('no_linked_identity');
  }

  return adoptIdentity(identities, linked, keyHash);
}
