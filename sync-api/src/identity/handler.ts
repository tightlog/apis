import type { HandlerInput } from '@tightlog/worker-utils/api';
import type { z } from 'zod';
import { fail } from '../api';
import type { SyncCaller } from '../api';
import type { Env } from '../env';
import type { IdentitySummary, RegisterResponse } from '../http';
import { syncDb } from '../database/sync-db';
import { TursoIdentityRepository } from '../repositories/identity-repository';
import type {
  IdentityRepository,
  UserMeta,
} from '../repositories/interfaces/identity-repository';
import clerkService from '../services/clerk/clerk-service';
import revenueCatService from '../services/revenuecat/revenuecat-service';
import type { registerSchema } from './schema';

export async function handleRegister({
  env,
  auth: { keyHash },
  body: input,
}: HandlerInput<
  Env,
  'POST /v1/sync/register',
  SyncCaller,
  z.output<typeof registerSchema>
>): Promise<Response> {
  const identities: IdentityRepository = new TursoIdentityRepository(
    syncDb(env),
  );
  const [user, identity] = await Promise.all([
    identities.getOrCreateUser(keyHash),
    input.clerkToken
      ? clerkService.verifyIdentity(env, input.clerkToken)
      : null,
  ]);

  const meta: UserMeta = {
    anglerName: input.anglerName,
  };

  if (identity) {
    const linkedElsewhere = await identities.getUserByClerkId(
      identity.clerkUserId,
    );
    if (linkedElsewhere && linkedElsewhere.id !== user.id) {
      return fail('clerk_linked_elsewhere');
    }

    meta.clerkUserId = identity.clerkUserId;
    meta.email = identity.email;
    meta.accountName = identity.accountName;
  }

  const { revenueCatAppUserId } = input;

  await identities.register(user.id, {
    meta,
    revenueCatAppUserId: revenueCatService.canClaimRevenueCatId(
      revenueCatAppUserId,
      keyHash,
      env.E2E_REVENUECAT_APP_USER_ID,
    )
      ? revenueCatAppUserId
      : null,
    device: input.deviceId
      ? {
          deviceId: input.deviceId,
          platform: input.platform,
          model: input.model,
          osName: input.osName,
          osVersion: input.osVersion,
          appVersion: input.appVersion,
        }
      : null,
  });

  return Response.json({
    userId: user.id,
    hasKeyEscrow: user.keyEscrow !== null,
  } satisfies RegisterResponse);
}

export async function handleIdentityProbe({
  env,
  auth: { keyHash },
}: HandlerInput<Env, 'GET /v1/sync/identity', SyncCaller>): Promise<Response> {
  const identities: IdentityRepository = new TursoIdentityRepository(
    syncDb(env),
  );
  const summary = await identities.getIdentitySummary(keyHash);
  return Response.json(summary satisfies IdentitySummary);
}
