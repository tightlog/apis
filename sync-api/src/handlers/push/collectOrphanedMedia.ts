import { bestEffort } from '@tightlog/worker-utils/worker/best-effort';
import { mediaKey } from '../../media';
import type { SyncRepo } from '../../repo';
import { mediaBasenameOf } from '../../tables';
import type { MediaTableName, SanitizedRow } from '../../tables';

export async function collectOrphanedMedia(
  repo: SyncRepo,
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

  const userId = await repo.getUserId(keyHash);
  if (!userId) {
    return;
  }

  const orphaned = await repo.listOrphanedMediaBasenames(userId, softDeleted);
  if (orphaned.length === 0) {
    return;
  }

  await repo.deleteMediaObjects(userId, orphaned);
  await Promise.all(
    orphaned.map(basename =>
      bestEffort('media-delete', () =>
        bucket.delete(mediaKey(userId, basename)),
      ),
    ),
  );
}
