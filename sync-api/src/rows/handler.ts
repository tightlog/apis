import type { HandlerInput } from '@tightlog/worker-utils/api';
import type { z } from 'zod';
import { fail } from '../api';
import type { SyncCaller, TableCaller } from '../api';
import type { Env } from '../env';
import {
  SYNC_AFTER_PARAM,
  SYNC_PUSH_MAX_ROWS,
  SYNC_SINCE_PARAM,
} from '../http';
import type {
  DigestResponse,
  PullResponse,
  PushBody,
  SyncTableRow,
} from '../http';
import { pullCursor } from './cursor';
import { collectOrphanedMedia } from './orphaned-media';
import type { pushSchema } from './schema';
import { syncDb } from '../database/sync-db';
import { TursoIdentityRepository } from '../repositories/identity-repository';
import type { IdentityRepository } from '../repositories/interfaces/identity-repository';
import type { SyncRowRepository } from '../repositories/interfaces/sync-row-repository';
import { TursoMediaObjectRepository } from '../repositories/media-object-repository';
import { TursoSyncRowRepository } from '../repositories/sync-row-repository';
import { isMediaTable, sanitizeRow, syncRowFromDb } from './tables';

export async function handlePull({
  env,
  auth: { keyHash, table },
  url,
}: HandlerInput<Env, 'GET /v1/sync/:table', TableCaller>): Promise<Response> {
  const syncRows: SyncRowRepository = new TursoSyncRowRepository(syncDb(env));

  if (url.searchParams.has(SYNC_AFTER_PARAM)) {
    const { rows, cursor, hasMore } = await syncRows.listAfter(
      table,
      keyHash,
      pullCursor(url.searchParams.get(SYNC_AFTER_PARAM)),
    );
    return Response.json({
      items: rows.map(row => syncRowFromDb(table, row)),
      cursor,
      hasMore,
    } satisfies PullResponse<SyncTableRow<typeof table>>);
  }

  const { rows, nextSince } = await syncRows.listSince(
    table,
    keyHash,
    pullCursor(url.searchParams.get(SYNC_SINCE_PARAM)),
  );
  return Response.json({
    items: rows.map(row => syncRowFromDb(table, row)),
    nextSince,
  } satisfies PullResponse<SyncTableRow<typeof table>>);
}

export async function handlePush({
  env,
  ctx,
  auth: { keyHash, table },
  body: { items },
}: HandlerInput<
  Env,
  'POST /v1/sync/:table',
  TableCaller,
  z.output<typeof pushSchema>
>): Promise<Response> {
  if (items === null) {
    return fail('items_required');
  }

  if (items.length > SYNC_PUSH_MAX_ROWS) {
    return fail('too_many_rows');
  }

  const nowMs = Date.now();
  const rows = items
    .map(item => sanitizeRow(table, item, nowMs))
    .filter(row => row !== null);

  if (rows.length === 0) {
    return Response.json({ items: [] } satisfies PushBody<
      SyncTableRow<typeof table>
    >);
  }

  const db = syncDb(env);
  const identities: IdentityRepository = new TursoIdentityRepository(db);
  const syncRows: SyncRowRepository = new TursoSyncRowRepository(db);
  const userId = await identities.ensureUserId(keyHash);
  const merged = await syncRows.upsertRows(table, userId, rows);

  if (isMediaTable(table) && env.MEDIA) {
    ctx.waitUntil(
      collectOrphanedMedia(
        identities,
        new TursoMediaObjectRepository(db),
        env.MEDIA,
        keyHash,
        table,
        rows,
      ),
    );
  }

  return Response.json({
    items: merged.map(row => syncRowFromDb(table, row)),
  } satisfies PushBody<SyncTableRow<typeof table>>);
}

export async function handleDigest({
  env,
  auth: { keyHash },
}: HandlerInput<Env, 'GET /v1/sync/digest', SyncCaller>): Promise<Response> {
  const syncRows: SyncRowRepository = new TursoSyncRowRepository(syncDb(env));
  const tables = await syncRows.tableDigests(keyHash);
  return Response.json({ tables } satisfies DigestResponse);
}
