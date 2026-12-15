import type { DashedDay } from '@tightlog/common/day-key';
import type { Db } from '@tightlog/worker-utils/sql';
import type { UploadBudgetRepository } from './interfaces/upload-budget-repository';

export class TursoUploadBudgetRepository implements UploadBudgetRepository {
  private readonly db: Db;

  constructor(db: Db) {
    this.db = db;
  }

  async reserveUploadBudget(
    day: DashedDay,
    ipHash: string,
    bytes: number,
    maxBytes: number,
  ): Promise<boolean> {
    const row =
      (
        await this.db.exec<{ bytes: number }>(
          `INSERT INTO media_upload_budget (day, ip_hash, bytes)
         SELECT ?1, ?2, ?3 WHERE ?3 <= ?4
         ON CONFLICT (day, ip_hash) DO UPDATE SET
           bytes = media_upload_budget.bytes + excluded.bytes
         WHERE media_upload_budget.bytes + excluded.bytes <= ?4
         RETURNING bytes`,
          [day, ipHash, bytes, maxBytes],
        )
      ).rows[0] ?? null;
    return row !== null;
  }

  async refundUploadBudget(
    day: DashedDay,
    ipHash: string,
    bytes: number,
  ): Promise<void> {
    await this.db.exec(
      `UPDATE media_upload_budget SET bytes = MAX(bytes - ?, 0)
         WHERE day = ? AND ip_hash = ?`,
      [bytes, day, ipHash],
    );
  }

  async pruneUploadBudget(beforeDay: DashedDay): Promise<void> {
    await this.db.exec('DELETE FROM media_upload_budget WHERE day < ?', [
      beforeDay,
    ]);
  }
}
