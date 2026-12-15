import { fail } from '../api';
import type { SyncCaller } from '../api';
import type { Env } from '../env';
import { syncDb } from '../database/sync-db';
import { TursoIdentityRepository } from '../repositories/identity-repository';
import type { IdentityRepository } from '../repositories/interfaces/identity-repository';
import type { MediaObjectRepository } from '../repositories/interfaces/media-object-repository';
import type { UploadBudgetRepository } from '../repositories/interfaces/upload-budget-repository';
import { TursoMediaObjectRepository } from '../repositories/media-object-repository';
import { TursoUploadBudgetRepository } from '../repositories/upload-budget-repository';

interface MediaAccess {
  bucket: R2Bucket;
  mediaObjects: MediaObjectRepository;
  uploadBudget: UploadBudgetRepository;
}

interface MediaAccessWithIdentities extends MediaAccess {
  identities: IdentityRepository;
}

export interface MediaCaller<UserId> extends MediaAccess {
  userId: UserId;
}

function mediaAccess(env: Env): MediaAccessWithIdentities {
  const bucket = env.MEDIA;
  if (!bucket) {
    return fail('media_unavailable');
  }

  const db = syncDb(env);
  return {
    bucket,
    identities: new TursoIdentityRepository(db),
    mediaObjects: new TursoMediaObjectRepository(db),
    uploadBudget: new TursoUploadBudgetRepository(db),
  };
}

export async function mediaWriter(
  env: Env,
  { keyHash }: SyncCaller,
): Promise<MediaCaller<string>> {
  const { identities, ...access } = mediaAccess(env);
  return { userId: await identities.ensureUserId(keyHash), ...access };
}

export async function mediaReader(
  env: Env,
  { keyHash }: SyncCaller,
): Promise<MediaCaller<string | null>> {
  const { identities, ...access } = mediaAccess(env);
  return { userId: await identities.getUserId(keyHash), ...access };
}
