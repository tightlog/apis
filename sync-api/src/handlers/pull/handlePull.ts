import { json } from '@tightlog/worker-utils/request/json';
import { createLibsqlDb } from '@tightlog/worker-utils/services/libsql';
import { syncError } from '../../errors';
import {
  SYNC_AFTER_PARAM,
  SYNC_SINCE_PARAM,
  isSyncTableName,
} from '../../http';
import type { PullResponse, SyncTableRow } from '../../http';
import { SyncRepo } from '../../repo';
import { syncRowFromDb } from '../../tables';
import type { Env } from '../../types';
import type { SyncCaller } from '../../utils/authenticate';

function cursorParam(url: URL, name: string): number {
  const value = Number(url.searchParams.get(name) ?? 0);
  return Number.isFinite(value) && value > 0 ? Math.trunc(value) : 0;
}

export async function handlePull(
  env: Env,
  { keyHash }: SyncCaller,
  table: string,
  url: URL,
): Promise<Response> {
  if (!isSyncTableName(table)) {
    throw syncError('unknown_table');
  }

  const repo = new SyncRepo(createLibsqlDb(env));

  if (url.searchParams.has(SYNC_AFTER_PARAM)) {
    const { rows, cursor, hasMore } = await repo.listAfter(
      table,
      keyHash,
      cursorParam(url, SYNC_AFTER_PARAM),
    );
    return json<PullResponse<SyncTableRow<typeof table>>>({
      items: rows.map(row => syncRowFromDb(table, row)),
      cursor,
      hasMore,
    });
  }

  const { rows, nextSince } = await repo.listSince(
    table,
    keyHash,
    cursorParam(url, SYNC_SINCE_PARAM),
  );
  return json<PullResponse<SyncTableRow<typeof table>>>({
    items: rows.map(row => syncRowFromDb(table, row)),
    nextSince,
  });
}
