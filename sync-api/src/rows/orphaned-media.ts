import { log } from '@tightlog/worker-utils/log';
import { mediaKey } from '../media/keys';
import type { IdentityRepository } from '../repositories/interfaces/identity-repository';
import type { MediaObjectRepository } from '../repositories/interfaces/media-object-repository';
import { mediaBasenameOf } from './tables';
import type { MediaTableName, SanitizedRow } from './tables';

export async function collectOrphanedMedia(
  identities: IdentityRepository,
  mediaObjects: MediaObjectRepository,
  bucket: R2Bucket,
  keyHash: string,
  table: MediaTableName,
  rows: SanitizedRow[],
): Promise<void> {
  const softDeleted = [
    ...new Set(
      rows
        .filter(row => row.deletedAt !== null)
        .map(row => mediaBasenameOf(table, row))
        .filter((value): value is string => value !== null),
    ),
  ];

  if (softDeleted.length === 0) {
    return;
  }

  const userId = await identities.getUserId(keyHash);
  if (!userId) {
    return;
  }

  const orphaned = await mediaObjects.listOrphanedMediaBasenames(
    userId,
    softDeleted,
  );
  if (orphaned.length === 0) {
    return;
  }

  await mediaObjects.deleteMediaObjects(userId, orphaned);
  await Promise.all(
    orphaned.map(async basename => {
      try {
        await bucket.delete(mediaKey(userId, basename));
      } catch (cause) {
        log.error('media-delete', cause);
      }
    }),
  );
}
