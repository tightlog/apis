import { fail, gate, SYNC_KEY, syncKeyGate, requireSyncCaller } from '../api';
import { parseContentAddressedBasename } from '../http';
import type { ContentAddressedBasename } from '../http';
import { mediaReader, mediaWriter } from './access';
import type { MediaCaller } from './access';

export interface MediaUpload extends MediaCaller<string> {
  basename: string;
  file: ContentAddressedBasename;
}

export const mediaDownloader = syncKeyGate(env => env.MEDIA_RATE_LIMITER);

export const mediaStatusReader = gate(
  SYNC_KEY,
  async ({ request, env }): Promise<MediaCaller<string | null>> =>
    mediaReader(
      env,
      await requireSyncCaller(request, env, env.MEDIA_RATE_LIMITER),
    ),
);

export const mediaUploader = gate(
  SYNC_KEY,
  async ({ request, env, params }): Promise<MediaUpload> => {
    const caller = await requireSyncCaller(
      request,
      env,
      env.MEDIA_RATE_LIMITER,
    );
    const { basename = '' } = params;
    const file = parseContentAddressedBasename(basename);
    if (!file) {
      return fail('invalid_basename');
    }

    return { ...(await mediaWriter(env, caller)), basename, file };
  },
);
