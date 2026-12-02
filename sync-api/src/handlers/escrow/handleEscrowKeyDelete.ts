import { json } from '@tightlog/worker-utils/request/json';
import { createLibsqlDb } from '@tightlog/worker-utils/services/libsql';
import type { SyncOkResponse } from '../../http';
import { SyncRepo } from '../../repo';
import type { Env } from '../../types';
import type { SyncCaller } from '../../utils/authenticate';

export async function handleEscrowKeyDelete(
  env: Env,
  { keyHash }: SyncCaller,
): Promise<Response> {
  const repo = new SyncRepo(createLibsqlDb(env));
  const user = await repo.getOrCreateUser(keyHash);
  await repo.setKeyEscrow(user.id, null).run();

  return json<SyncOkResponse>({ ok: true });
}
