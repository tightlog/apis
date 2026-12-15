import type { HandlerInput } from '@tightlog/worker-utils/api';
import type { z } from 'zod';
import type { SyncCaller } from '../api';
import type { Env } from '../env';
import type { RecoveryNoticesResponse, SyncOkResponse } from '../http';
import { syncDb } from '../database/sync-db';
import type { RecoveryNoticeRepository } from '../repositories/interfaces/recovery-notice-repository';
import { TursoRecoveryNoticeRepository } from '../repositories/recovery-notice-repository';
import type { recoveryNoticesAckSchema } from './schema';

export async function handleRecoveryNoticesPull({
  env,
  auth: { keyHash },
}: HandlerInput<
  Env,
  'GET /v1/sync/recovery-notices',
  SyncCaller
>): Promise<Response> {
  const recoveryNotices: RecoveryNoticeRepository =
    new TursoRecoveryNoticeRepository(syncDb(env));
  const notices = await recoveryNotices.listUnreadRecoveryNotices(keyHash);
  return Response.json({ items: notices } satisfies RecoveryNoticesResponse);
}

export async function handleRecoveryNoticesAck({
  env,
  auth: { keyHash },
  body,
}: HandlerInput<
  Env,
  'POST /v1/sync/recovery-notices/ack',
  SyncCaller,
  z.output<typeof recoveryNoticesAckSchema>
>): Promise<Response> {
  const ids = (body.ids ?? []).filter(id => id !== '');

  if (ids.length > 0) {
    const recoveryNotices: RecoveryNoticeRepository =
      new TursoRecoveryNoticeRepository(syncDb(env));
    await recoveryNotices.markRecoveryNoticesRead(keyHash, ids);
  }

  return Response.json({ ok: true } satisfies SyncOkResponse);
}
