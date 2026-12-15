import type { Db, SqlRow } from '@tightlog/worker-utils/sql';
import type { SyncTableName } from '../../src/http';
import { TursoIdentityRepository } from '../../src/repositories/identity-repository';
import { TursoKeyEscrowRepository } from '../../src/repositories/key-escrow-repository';
import { TursoMediaObjectRepository } from '../../src/repositories/media-object-repository';
import { TursoRecoveryNoticeRepository } from '../../src/repositories/recovery-notice-repository';
import { TursoSyncRowRepository } from '../../src/repositories/sync-row-repository';
import { TursoUploadBudgetRepository } from '../../src/repositories/upload-budget-repository';
import type { SanitizedRow } from '../../src/rows/tables';

export interface SyncRepositories {
  identities: TursoIdentityRepository;
  keyEscrow: TursoKeyEscrowRepository;
  mediaObjects: TursoMediaObjectRepository;
  recoveryNotices: TursoRecoveryNoticeRepository;
  syncRows: TursoSyncRowRepository;
  uploadBudget: TursoUploadBudgetRepository;
  upsertRows(
    table: SyncTableName,
    keyHash: string,
    rows: SanitizedRow[],
  ): Promise<SqlRow[]>;
}

export function syncRepositories(db: Db): SyncRepositories {
  const identities = new TursoIdentityRepository(db);
  const syncRows = new TursoSyncRowRepository(db);
  return {
    identities,
    keyEscrow: new TursoKeyEscrowRepository(db),
    mediaObjects: new TursoMediaObjectRepository(db),
    recoveryNotices: new TursoRecoveryNoticeRepository(db),
    syncRows,
    uploadBudget: new TursoUploadBudgetRepository(db),
    async upsertRows(table, keyHash, rows) {
      if (rows.length === 0) {
        return [];
      }

      return syncRows.upsertRows(
        table,
        await identities.ensureUserId(keyHash),
        rows,
      );
    },
  };
}
