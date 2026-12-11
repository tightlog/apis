import { json } from '@tightlog/worker-utils/request/json';
import { createLibsqlDb } from '@tightlog/worker-utils/services/libsql';
import type { DigestResponse } from '../../http';
import { SyncRepo } from '../../repo';
import type { Env } from '../../types';
import type { SyncCaller } from '../../utils/authenticate';

export async function handleDigest(
  env: Env,
  { keyHash }: SyncCaller,
): Promise<Response> {
  const tables = await new SyncRepo(createLibsqlDb(env)).tableDigests(keyHash);
  return json<DigestResponse>({ tables });
}
