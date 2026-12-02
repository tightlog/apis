import { json } from '@tightlog/worker-utils/request/json';
import { syncBody } from '../../body';
import { syncError } from '../../errors';
import {
  parseContentAddressedBasename,
  SYNC_MEDIA_STATUS_MAX_NAMES,
} from '../../http';
import type { MediaStatusResponse } from '../../http';
import type { Env } from '../../types';
import type { SyncCaller } from '../../utils/authenticate';
import {
  mediaStatusBodyLimit,
  mediaStatusSchema,
} from '../../validation/media';
import { mediaReader } from './mediaCaller';

export async function handleMediaStatus(
  request: Request,
  env: Env,
  caller: SyncCaller,
): Promise<Response> {
  const { userId, repo } = await mediaReader(env, caller);
  const { names } = await syncBody(
    request,
    mediaStatusSchema,
    mediaStatusBodyLimit,
  );
  if (names === null) {
    throw syncError('names_required');
  }

  if (names.length > SYNC_MEDIA_STATUS_MAX_NAMES) {
    throw syncError('too_many_names');
  }

  const wanted = names.filter(
    name => parseContentAddressedBasename(name) !== null,
  );
  const [present, usage] =
    userId === null
      ? [new Set<string>(), { bytes: 0, objects: 0 }]
      : await Promise.all([
          repo.listExistingMediaBasenames(userId, wanted),
          repo.mediaUsage(userId),
        ]);

  return json<MediaStatusResponse>({
    missing: wanted.filter(name => !present.has(name)),
    usage,
  });
}
