import { describe, expect, test } from 'vitest';
import { clerkIdentity } from '../src/identity/clerk-identity';
import type { ClerkIdentity } from '../src/identity/clerk-identity';

describe('clerkIdentity', () => {
  test('a user with a primary email and a name', () => {
    const user = {
      primaryEmailAddress: { emailAddress: 'ana@example.com' },
      emailAddresses: [
        { emailAddress: 'old@example.com' },
        { emailAddress: 'ana@example.com' },
      ],
      fullName: 'Ana Angler',
    };

    expect(clerkIdentity('user_ana', user)).toEqual<ClerkIdentity>({
      clerkUserId: 'user_ana',
      email: 'ana@example.com',
      accountName: 'Ana Angler',
    });
  });

  test('a user with no primary email', () => {
    const user = {
      primaryEmailAddress: null,
      emailAddresses: [{ emailAddress: 'first@example.com' }],
      fullName: 'Ana Angler',
    };

    expect(clerkIdentity('user_ana', user)).toEqual<ClerkIdentity>({
      clerkUserId: 'user_ana',
      email: 'first@example.com',
      accountName: 'Ana Angler',
    });
  });

  test('a user with no email and no name', () => {
    const user = {
      primaryEmailAddress: null,
      emailAddresses: [],
      fullName: null,
    };

    expect(clerkIdentity('user_ana', user)).toEqual<ClerkIdentity>({
      clerkUserId: 'user_ana',
      email: null,
      accountName: null,
    });
  });

  test('a name with spaces around it', () => {
    const user = {
      primaryEmailAddress: null,
      emailAddresses: [],
      fullName: '  Ana Angler ',
    };

    expect(clerkIdentity('user_ana', user)).toEqual<ClerkIdentity>({
      clerkUserId: 'user_ana',
      email: null,
      accountName: 'Ana Angler',
    });
  });

  test('a user Clerk could not return', () => {
    expect(clerkIdentity('user_ana', null)).toEqual<ClerkIdentity>({
      clerkUserId: 'user_ana',
      email: null,
      accountName: null,
    });
  });
});
