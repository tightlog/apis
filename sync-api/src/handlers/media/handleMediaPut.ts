import { bodyError } from '@tightlog/worker-utils/request/body';
import { checkContentLength } from '@tightlog/worker-utils/request/size';
import { clientKey } from '@tightlog/worker-utils/request/rate-limit';
import { json } from '@tightlog/worker-utils/request/json';
import { syncError } from '../../errors';
import { sha256HexOfText } from '@tightlog/worker-utils/utils/sha256';
import {
  parseContentAddressedBasename,
  mediaQuotaExceeded,
  SYNC_MEDIA_MAX_BYTES,
  SYNC_MEDIA_QUOTA_BYTES,
  SYNC_MEDIA_QUOTA_OBJECTS,
} from '../../http';
import { MAX_IP_DAILY_UPLOAD_BYTES, mediaKey, utcDay } from '../../media';
import type { SyncRepo } from '../../repo';
import type { SyncCaller } from '../../utils/authenticate';
import type { Env } from '../../types';
import { mediaWriter } from './mediaCaller';
import type { MediaPutResponse } from '../../http';

async function quotaRefusal(
  repo: SyncRepo,
  userId: string,
  declared: number,
): Promise<never> {
  throw syncError(
    mediaQuotaExceeded(await repo.mediaUsage(userId), declared) ??
      'media_quota_bytes',
  );
}

export async function handleMediaPut(
  request: Request,
  env: Env,
  caller: SyncCaller,
  basename: string,
): Promise<Response> {
  const parsed = parseContentAddressedBasename(basename);

  if (!parsed) {
    throw syncError('invalid_basename');
  }

  const { bucket, repo, userId } = await mediaWriter(env, caller);

  const length = checkContentLength(request, SYNC_MEDIA_MAX_BYTES);
  if (!length.ok) {
    throw bodyError(
      length.reason === 'too_large'
        ? 'payload_too_large'
        : 'content_length_required',
    );
  }

  if (!request.body || request.headers.get('content-length') === '0') {
    throw syncError('body_required');
  }

  const declared = Number(request.headers.get('content-length'));

  const reserved = await repo.reserveMediaObject(
    userId,
    { basename, bytes: declared, contentType: parsed.contentType },
    { maxBytes: SYNC_MEDIA_QUOTA_BYTES, maxObjects: SYNC_MEDIA_QUOTA_OBJECTS },
  );

  if (!reserved && !(await repo.hasMediaObject(userId, basename))) {
    return quotaRefusal(repo, userId, declared);
  }

  const day = utcDay(Date.now());
  const ipHash = await sha256HexOfText(clientKey(request));

  const release = async (): Promise<void> => {
    if (reserved) {
      await repo.releaseMediaReservation(userId, basename);
    }
  };

  if (
    !(await repo.reserveUploadBudget(
      day,
      ipHash,
      declared,
      MAX_IP_DAILY_UPLOAD_BYTES,
    ))
  ) {
    await release();
    throw syncError('media_quota_daily');
  }

  const releaseAll = async (): Promise<void> => {
    await release();
    await repo.refundUploadBudget(day, ipHash, declared);
  };

  let stored: R2Object | null;

  try {
    stored = await bucket.put(mediaKey(userId, basename), request.body, {
      httpMetadata: { contentType: parsed.contentType },
      sha256: parsed.sha256,
    });
  } catch (error) {
    await releaseAll();
    // The R2 binding puts the R2 error code at the end of the message. 10037
    // is BadDigest: the body does not match the sha256 given with the put.
    if (error instanceof Error && error.message.endsWith('(10037)')) {
      throw syncError('checksum_mismatch');
    }

    throw error;
  }

  if (!stored) {
    await releaseAll();
    throw syncError('upload_failed');
  }

  await repo.upsertMediaObject(userId, {
    basename,
    bytes: stored.size,
    contentType: parsed.contentType,
  });
  return json<MediaPutResponse>({ basename, bytes: stored.size });
}
