import { json } from '@tightlog/worker-utils/request/json';
import { createLibsqlDb } from '@tightlog/worker-utils/services/libsql';
import { syncBody } from '../../body';
import { syncError } from '../../errors';
import {
  isSyncTableName,
  SYNC_PUSH_MAX_BYTES,
  SYNC_PUSH_MAX_ROWS,
} from '../../http';
import type { PushBody, SyncTableRow } from '../../http';
import { SyncRepo } from '../../repo';
import { isMediaTable, sanitizeRow, syncRowFromDb } from '../../tables';
import type { Env } from '../../types';
import type { SyncCaller } from '../../utils/authenticate';
import { pushSchema } from '../../validation/push';
import { collectOrphanedMedia } from './collectOrphanedMedia';

export async function handlePush(
  request: Request,
  env: Env,
  { keyHash }: SyncCaller,
  table: string,
  ctx: ExecutionContext,
): Promise<Response> {
  if (!isSyncTableName(table)) {
    throw syncError('unknown_table');
  }

  const { items } = await syncBody(
    request,
    pushSchema,
    SYNC_PUSH_MAX_BYTES,
    true,
  );

  if (items === null) {
    throw syncError('items_required');
  }

  if (items.length > SYNC_PUSH_MAX_ROWS) {
    throw syncError('too_many_rows');
  }

  const nowMs = Date.now();
  const rows = items
    .map(item => sanitizeRow(table, item, nowMs))
    .filter(row => row !== null);

  if (rows.length === 0) {
    return json<PushBody<SyncTableRow<typeof table>>>({ items: [] });
  }

  const repo = new SyncRepo(createLibsqlDb(env));
  const merged = await repo.upsertRows(table, keyHash, rows);

  if (isMediaTable(table) && env.MEDIA) {
    ctx.waitUntil(collectOrphanedMedia(repo, env.MEDIA, keyHash, table, rows));
  }

  return json<PushBody<SyncTableRow<typeof table>>>({
    items: merged.map(row => syncRowFromDb(table, row)),
  });
}
