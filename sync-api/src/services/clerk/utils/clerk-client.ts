import { createClerkClient } from '@clerk/backend';

const clerkClients = new Map<string, ReturnType<typeof createClerkClient>>();

export function clerkClient(
  secretKey: string,
): ReturnType<typeof createClerkClient> {
  let client = clerkClients.get(secretKey);
  if (!client) {
    client = createClerkClient({ secretKey });
    clerkClients.set(secretKey, client);
  }

  return client;
}
