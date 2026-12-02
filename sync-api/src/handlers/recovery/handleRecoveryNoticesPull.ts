import { json } from '@tightlog/worker-utils/request/json';
import { createLibsqlDb } from '@tightlog/worker-utils/services/libsql';
import type { RecoveryNoticesResponse } from '../../http';
import { SyncRepo } from '../../repo';
import type { Env } from '../../types';
import type { SyncCaller } from '../../utils/authenticate';

export async function handleRecoveryNoticesPull(
  env: Env,
  { keyHash }: SyncCaller,
): Promise<Response> {
  const notices = await new SyncRepo(
    createLibsqlDb(env),
  ).listUnreadRecoveryNotices(keyHash);
  return json<RecoveryNoticesResponse>({ items: notices });
}
