import { r2Get } from '@tightlog/worker-utils/services/r2';
import { syncError } from '../../errors';
import { parseContentAddressedBasename } from '../../http';
import { mediaKey } from '../../media';
import type { Env } from '../../types';
import type { SyncCaller } from '../../utils/authenticate';
import { mediaReader } from './mediaCaller';

export async function handleMediaGet(
  request: Request,
  env: Env,
  caller: SyncCaller,
  basename: string,
): Promise<Response> {
  if (!parseContentAddressedBasename(basename)) {
    throw syncError('invalid_basename');
  }

  const { userId, bucket } = await mediaReader(env, caller);
  if (userId === null) {
    throw syncError('not_found');
  }

  return r2Get(bucket, mediaKey(userId, basename), request, {
    cacheControl: 'private, max-age=31536000, immutable',
  });
}
