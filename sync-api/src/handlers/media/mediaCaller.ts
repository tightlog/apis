import { createLibsqlDb } from '@tightlog/worker-utils/services/libsql';
import { syncError } from '../../errors';
import { SyncRepo } from '../../repo';
import type { Env } from '../../types';
import type { SyncCaller } from '../../utils/authenticate';

interface MediaAccess {
  bucket: R2Bucket;
  repo: SyncRepo;
}

export interface MediaCaller<UserId> extends MediaAccess {
  userId: UserId;
}

function mediaAccess(env: Env): MediaAccess {
  const bucket = env.MEDIA;
  if (!bucket) {
    throw syncError('media_unavailable');
  }

  return { bucket, repo: new SyncRepo(createLibsqlDb(env)) };
}

export async function mediaWriter(
  env: Env,
  { keyHash }: SyncCaller,
): Promise<MediaCaller<string>> {
  const { bucket, repo } = mediaAccess(env);
  return { userId: await repo.ensureUserId(keyHash), bucket, repo };
}

export async function mediaReader(
  env: Env,
  { keyHash }: SyncCaller,
): Promise<MediaCaller<string | null>> {
  const { bucket, repo } = mediaAccess(env);
  return { userId: await repo.getUserId(keyHash), bucket, repo };
}
