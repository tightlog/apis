import type { RegisterResponse } from '../../http';
import { json } from '@tightlog/worker-utils/request/json';
import { createLibsqlDb } from '@tightlog/worker-utils/services/libsql';
import { syncBody } from '../../body';
import { syncError } from '../../errors';
import type { UserMeta } from '../../repo';
import { SyncRepo } from '../../repo';
import { canClaimRevenueCatId } from '../../revenuecat';
import { clerkService } from '../../services/clerk-service';
import type { Env } from '../../types';
import type { SyncCaller } from '../../utils/authenticate';
import { metaBodyLimit } from '../../constants/body-limits';
import { registerSchema } from '../../validation/register';

export async function handleRegister(
  request: Request,
  env: Env,
  { keyHash }: SyncCaller,
): Promise<Response> {
  const input = await syncBody(request, registerSchema, metaBodyLimit);

  const repo = new SyncRepo(createLibsqlDb(env));
  const [user, identity] = await Promise.all([
    repo.getOrCreateUser(keyHash),
    input.clerkToken
      ? clerkService.verifyIdentity(env, input.clerkToken)
      : null,
  ]);

  const meta: UserMeta = {
    anglerName: input.anglerName,
  };

  if (identity) {
    if (identity instanceof Response) {
      return identity;
    }

    const linkedElsewhere = await repo.getUserByClerkId(identity.clerkUserId);
    if (linkedElsewhere && linkedElsewhere.id !== user.id) {
      throw syncError('clerk_linked_elsewhere');
    }

    meta.clerkUserId = identity.clerkUserId;
    meta.email = identity.email;
    meta.accountName = identity.accountName;
  }

  const statements = [repo.updateUserMeta(user.id, meta)];

  const { revenueCatAppUserId } = input;

  if (
    canClaimRevenueCatId(
      revenueCatAppUserId,
      keyHash,
      env.E2E_REVENUECAT_APP_USER_ID,
    )
  ) {
    statements.push(repo.claimRevenueCatId(user.id, revenueCatAppUserId));
  }

  if (input.deviceId) {
    statements.push(
      repo.upsertDevice(user.id, {
        deviceId: input.deviceId,
        platform: input.platform,
        model: input.model,
        osName: input.osName,
        osVersion: input.osVersion,
        appVersion: input.appVersion,
      }),
    );
  }

  await repo.batch(statements);

  const response: RegisterResponse = {
    userId: user.id,
    hasKeyEscrow: user.keyEscrow !== null,
  };
  return json<RegisterResponse>(response);
}
