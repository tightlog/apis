import type { IdentitySummary } from '../../http';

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

export interface UserMeta {
  anglerName?: string | null;
  clerkUserId?: string | null;
  email?: string | null;
  accountName?: string | null;
}

export interface DeviceMeta {
  deviceId: string;
  platform: string | null;
  model: string | null;
  osName: string | null;
  osVersion: string | null;
  appVersion: string | null;
}

export interface Registration {
  meta: UserMeta;
  revenueCatAppUserId: string | null;
  device: DeviceMeta | null;
}

export interface IdentityRepository {
  getOrCreateUser(keyHash: string): Promise<SyncUser>;
  getUserId(keyHash: string): Promise<string | null>;
  ensureUserId(keyHash: string): Promise<string>;
  getIdentitySummary(keyHash: string): Promise<IdentitySummary>;
  getUserByClerkId(clerkUserId: string): Promise<SyncUser | null>;
  getUserByRevenueCatId(appUserId: string): Promise<SyncUser | null>;
  userHasData(userId: string): Promise<boolean>;
  claimRevenueCatId(userId: string, appUserId: string): Promise<void>;
  register(userId: string, registration: Registration): Promise<void>;
  rekeyUser(
    user: SyncUser,
    newKeyHash: string,
    placeholderUserId: string | null,
  ): Promise<void>;
}
