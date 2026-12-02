import { json } from '@tightlog/worker-utils/request/json';
import { createLibsqlDb } from '@tightlog/worker-utils/services/libsql';
import { syncBody } from '../../body';
import { metaBodyLimit } from '../../constants/body-limits';
import type { SyncOkResponse } from '../../http';
import { SyncRepo } from '../../repo';
import type { Env } from '../../types';
import type { SyncCaller } from '../../utils/authenticate';
import { recoveryNoticesAckSchema } from '../../validation/recovery';

export async function handleRecoveryNoticesAck(
  request: Request,
  env: Env,
  { keyHash }: SyncCaller,
): Promise<Response> {
  const body = await syncBody(request, recoveryNoticesAckSchema, metaBodyLimit);
  const ids = (body.ids ?? []).filter(id => id !== '');

  if (ids.length > 0) {
    await new SyncRepo(createLibsqlDb(env))
      .markRecoveryNoticesRead(keyHash, ids)
      .run();
  }

  return json<SyncOkResponse>({ ok: true });
}
