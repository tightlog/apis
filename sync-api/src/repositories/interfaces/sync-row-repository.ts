import type { SqlRow } from '@tightlog/worker-utils/sql';
import type { SyncTableName, TableDigest } from '../../http';
import type { SanitizedRow } from '../../rows/tables';

export interface SincePage {
  rows: SqlRow[];
  nextSince: number | null;
}

export interface AfterPage {
  rows: SqlRow[];
  cursor: number;
  hasMore: boolean;
}

export interface SyncRowRepository {
  listSince(
    table: SyncTableName,
    keyHash: string,
    sinceMs: number,
  ): Promise<SincePage>;
  listAfter(
    table: SyncTableName,
    keyHash: string,
    afterSeq: number,
  ): Promise<AfterPage>;
  tableDigests(keyHash: string): Promise<Record<SyncTableName, TableDigest>>;
  upsertRows(
    table: SyncTableName,
    userId: string,
    rows: SanitizedRow[],
  ): Promise<SqlRow[]>;
}
