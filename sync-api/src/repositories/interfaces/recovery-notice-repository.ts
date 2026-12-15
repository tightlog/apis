import type { RecoveryNotice } from '../../http';

export interface RecoveryNoticeRepository {
  listUnreadRecoveryNotices(keyHash: string): Promise<RecoveryNotice[]>;
  markRecoveryNoticesRead(keyHash: string, allIds: string[]): Promise<void>;
}
