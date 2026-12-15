import type { HandlerInput } from '@tightlog/worker-utils/api';
import { clientIpKey } from '@tightlog/worker-utils/api';
import { serveR2Object } from '@tightlog/worker-utils/r2';
import { sha256HexOfText } from '@tightlog/common/encoding';
import type { z } from 'zod';
import { fail } from '../api';
import type { SyncCaller } from '../api';
import type { Env } from '../env';
import {
  mediaQuotaExceeded,
  parseContentAddressedBasename,
  SYNC_MEDIA_QUOTA_BYTES,
  SYNC_MEDIA_QUOTA_OBJECTS,
  SYNC_MEDIA_STATUS_MAX_NAMES,
} from '../http';
import type { MediaPutResponse, MediaStatusResponse } from '../http';
import type { MediaObjectRepository } from '../repositories/interfaces/media-object-repository';
import { mediaReader } from './access';
import type { MediaCaller } from './access';
import type { MediaUpload } from './gate';
import { MAX_IP_DAILY_UPLOAD_BYTES, mediaKey } from './keys';
import { dashedDay } from '@tightlog/common/day-key';
import type { mediaStatusSchema } from './schema';

async function quotaRefusal(
  mediaObjects: MediaObjectRepository,
  userId: string,
  declared: number,
): Promise<never> {
  return fail(
    mediaQuotaExceeded(await mediaObjects.mediaUsage(userId), declared) ??
      'media_quota_bytes',
  );
}

export async function handleMediaPut({
  request,
  auth: { bucket, mediaObjects, uploadBudget, userId, basename, file },
  body,
}: HandlerInput<
  Env,
  'PUT /v1/sync/media/:basename',
  MediaUpload,
  ReadableStream<Uint8Array>
>): Promise<Response> {
  if (!request.body || request.headers.get('content-length') === '0') {
    return fail('body_required');
  }

  const declared = Number(request.headers.get('content-length'));

  const reserved = await mediaObjects.reserveMediaObject(
    userId,
    { basename, bytes: declared, contentType: file.contentType },
    { maxBytes: SYNC_MEDIA_QUOTA_BYTES, maxObjects: SYNC_MEDIA_QUOTA_OBJECTS },
  );

  if (!reserved && !(await mediaObjects.hasMediaObject(userId, basename))) {
    return quotaRefusal(mediaObjects, userId, declared);
  }

  const day = dashedDay(Date.now());
  const ipHash = await sha256HexOfText(clientIpKey(request));

  const release = async (): Promise<void> => {
    if (reserved) {
      await mediaObjects.releaseMediaReservation(userId, basename);
    }
  };

  if (
    !(await uploadBudget.reserveUploadBudget(
      day,
      ipHash,
      declared,
      MAX_IP_DAILY_UPLOAD_BYTES,
    ))
  ) {
    await release();
    return fail('media_quota_daily');
  }

  const releaseAll = async (): Promise<void> => {
    await release();
    await uploadBudget.refundUploadBudget(day, ipHash, declared);
  };

  let stored: R2Object | null;

  try {
    stored = await bucket.put(mediaKey(userId, basename), body, {
      httpMetadata: { contentType: file.contentType },
      sha256: file.sha256,
    });
  } catch (error) {
    await releaseAll();
    // The R2 binding puts the R2 error code at the end of the message. 10037
    // is BadDigest: the body does not match the sha256 given with the put.
    if (error instanceof Error && error.message.endsWith('(10037)')) {
      return fail('checksum_mismatch');
    }

    throw error;
  }

  if (!stored) {
    await releaseAll();
    return fail('upload_failed');
  }

  await mediaObjects.upsertMediaObject(userId, {
    basename,
    bytes: stored.size,
    contentType: file.contentType,
  });
  return Response.json({
    basename,
    bytes: stored.size,
  } satisfies MediaPutResponse);
}

export async function handleMediaGet({
  request,
  env,
  auth,
  params: { basename },
}: HandlerInput<
  Env,
  'GET /v1/sync/media/:basename',
  SyncCaller
>): Promise<Response> {
  if (!parseContentAddressedBasename(basename)) {
    return fail('invalid_basename');
  }

  const { userId, bucket } = await mediaReader(env, auth);
  if (userId === null) {
    return fail('not_found');
  }

  return serveR2Object(bucket, mediaKey(userId, basename), request, {
    cacheControl: 'private, max-age=31536000, immutable',
  });
}

export async function handleMediaStatus({
  auth: { userId, mediaObjects },
  body: { names },
}: HandlerInput<
  Env,
  'POST /v1/sync/media/status',
  MediaCaller<string | null>,
  z.output<typeof mediaStatusSchema>
>): Promise<Response> {
  if (names === null) {
    return fail('names_required');
  }

  if (names.length > SYNC_MEDIA_STATUS_MAX_NAMES) {
    return fail('too_many_names');
  }

  const wanted = names.filter(
    name => parseContentAddressedBasename(name) !== null,
  );
  const [present, usage] =
    userId === null
      ? [new Set<string>(), { bytes: 0, objects: 0 }]
      : await Promise.all([
          mediaObjects.listExistingMediaBasenames(userId, wanted),
          mediaObjects.mediaUsage(userId),
        ]);

  return Response.json({
    missing: wanted.filter(name => !present.has(name)),
    usage,
  } satisfies MediaStatusResponse);
}
