import type { User } from '@clerk/backend';
import type { Env } from '../../env';
import { log } from '@tightlog/worker-utils/log';
import { requireClerkUserId } from '@tightlog/worker-utils/clerk';
import { clerkClient } from './utils/clerk-client';
import { clerkIdentity } from '../../identity/clerk-identity';
import type { ClerkIdentity } from '../../identity/clerk-identity';

const clerkService = {
  verifyIdentity: async (env: Env, token: string): Promise<ClerkIdentity> => {
    const clerkUserId = await requireClerkUserId(token, env);
    let user: User | null = null;
    try {
      // SAFETY: requireClerkUserId throws not_configured when the key is unset.
      user = await clerkClient(env.CLERK_SECRET_KEY as string).users.getUser(
        clerkUserId,
      );
    } catch (cause) {
      log.error('clerk-get-user', cause);
    }

    return clerkIdentity(clerkUserId, user);
  },
};

export default clerkService;
