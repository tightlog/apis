import type { DashedDay } from '@tightlog/common/day-key';

export interface UploadBudgetRepository {
  reserveUploadBudget(
    day: DashedDay,
    ipHash: string,
    bytes: number,
    maxBytes: number,
  ): Promise<boolean>;
  refundUploadBudget(
    day: DashedDay,
    ipHash: string,
    bytes: number,
  ): Promise<void>;
  pruneUploadBudget(beforeDay: DashedDay): Promise<void>;
}
