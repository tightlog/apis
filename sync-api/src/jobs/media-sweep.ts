import { log } from '@tightlog/worker-utils/log';
import { sweepOrphans } from '@tightlog/worker-utils/sql';
import type { Env } from '../env';
import { mediaKey, UNREFERENCED_MEDIA_TTL_MS } from '../media/keys';
import { DAY_MS, dashedDay } from '@tightlog/common/day-key';
import { syncDb } from '../database/sync-db';
import type { MediaObjectRepository } from '../repositories/interfaces/media-object-repository';
import type { UploadBudgetRepository } from '../repositories/interfaces/upload-budget-repository';
import { TursoMediaObjectRepository } from '../repositories/media-object-repository';
import { TursoUploadBudgetRepository } from '../repositories/upload-budget-repository';

const SWEEP_BATCH = 500;

const MAX_SWEEP_BATCHES = 20;

export async function sweepUnreferencedMedia(
  mediaObjects: MediaObjectRepository,
  uploadBudget: UploadBudgetRepository,
  bucket: R2Bucket | undefined,
  nowMs: number,
): Promise<number> {
  await uploadBudget.pruneUploadBudget(dashedDay(nowMs - DAY_MS));

  if (!bucket) {
    return 0;
  }

  const createdBefore = new Date(
    nowMs - UNREFERENCED_MEDIA_TTL_MS,
  ).toISOString();
  const result = await sweepOrphans({
    claim: limit => mediaObjects.deleteUnreferencedMedia(createdBefore, limit),
    remove: rows =>
      bucket.delete(rows.map(row => mediaKey(row.userId, row.basename))),
    restore: rows => mediaObjects.restoreMediaObjects(rows),
    batchSize: SWEEP_BATCH,
    maxBatches: MAX_SWEEP_BATCHES,
  });
  if (!result.ok) {
    log.error('media-sweep', result.error);
  }

  return result.swept;
}

export async function runMediaSweep(
  controller: ScheduledController,
  env: Env,
): Promise<void> {
  const db = syncDb(env);
  await sweepUnreferencedMedia(
    new TursoMediaObjectRepository(db),
    new TursoUploadBudgetRepository(db),
    env.MEDIA,
    controller.scheduledTime,
  );
}
