export interface ClerkIdentity {
  clerkUserId: string;
  email: string | null;
  accountName: string | null;
}

interface ClerkEmail {
  emailAddress: string;
}

export interface ClerkProfile {
  primaryEmailAddress: ClerkEmail | null;
  emailAddresses: ClerkEmail[];
  fullName: string | null;
}

export function clerkIdentity(
  clerkUserId: string,
  profile: ClerkProfile | null,
): ClerkIdentity {
  return {
    clerkUserId,
    email:
      profile?.primaryEmailAddress?.emailAddress ??
      profile?.emailAddresses[0]?.emailAddress ??
      null,
    accountName: profile?.fullName?.trim() ?? null,
  };
}
