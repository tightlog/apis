import { json } from '@tightlog/worker-utils/request/json';
import { createLibsqlDb } from '@tightlog/worker-utils/services/libsql';
import { syncError } from '../../errors';
import type { SyncOkResponse } from '../../http';
import { encryptKeyEscrow, isEscrowSecret } from '../../key-escrow';
import { SyncRepo } from '../../repo';
import type { Env } from '../../types';
import type { SyncCaller } from '../../utils/authenticate';

export async function handleEscrowKey(
  env: Env,
  caller: SyncCaller,
): Promise<Response> {
  const secret = env.KEY_ESCROW_SECRET;
  if (!secret || !isEscrowSecret(secret)) {
    throw syncError('not_configured');
  }

  const repo = new SyncRepo(createLibsqlDb(env));
  const user = await repo.getOrCreateUser(caller.keyHash);
  const ciphertext = await encryptKeyEscrow(secret, caller.token, {
    userId: user.id,
    keyHash: caller.keyHash,
  });
  await repo.setKeyEscrow(user.id, ciphertext).run();

  return json<SyncOkResponse>({ ok: true });
}
