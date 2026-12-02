import { json } from '@tightlog/worker-utils/request/json';
import { createLibsqlDb } from '@tightlog/worker-utils/services/libsql';
import type { IdentitySummary } from '../../http';
import { SyncRepo } from '../../repo';
import type { Env } from '../../types';
import type { SyncCaller } from '../../utils/authenticate';

export async function handleIdentityProbe(
  env: Env,
  { keyHash }: SyncCaller,
): Promise<Response> {
  const summary = await new SyncRepo(createLibsqlDb(env)).getIdentitySummary(
    keyHash,
  );
  return json<IdentitySummary>(summary);
}
