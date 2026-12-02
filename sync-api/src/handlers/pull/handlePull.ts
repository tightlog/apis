import { json } from '@tightlog/worker-utils/request/json';
import { createLibsqlDb } from '@tightlog/worker-utils/services/libsql';
import { syncError } from '../../errors';
import { SYNC_SINCE_PARAM, isSyncTableName } from '../../http';
import type { PullResponse, SyncTableRow } from '../../http';
import { SyncRepo } from '../../repo';
import { syncRowFromDb } from '../../tables';
import type { Env } from '../../types';
import type { SyncCaller } from '../../utils/authenticate';

export async function handlePull(
  env: Env,
  { keyHash }: SyncCaller,
  table: string,
  url: URL,
): Promise<Response> {
  if (!isSyncTableName(table)) {
    throw syncError('unknown_table');
  }

  const since = Number(url.searchParams.get(SYNC_SINCE_PARAM) ?? 0);
  const sinceMs = Number.isFinite(since) && since > 0 ? Math.trunc(since) : 0;

  const { rows, nextSince } = await new SyncRepo(createLibsqlDb(env)).listSince(
    table,
    keyHash,
    sinceMs,
  );
  return json<PullResponse<SyncTableRow<typeof table>>>({
    items: rows.map(row => syncRowFromDb(table, row)),
    nextSince,
  });
}
