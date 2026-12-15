import type { HandlerInput } from '@tightlog/worker-utils/api';
import { fail } from '../api';
import type { SyncCaller } from '../api';
import type { Env } from '../env';
import type { SyncOkResponse } from '../http';
import { syncDb } from '../database/sync-db';
import { TursoIdentityRepository } from '../repositories/identity-repository';
import type { IdentityRepository } from '../repositories/interfaces/identity-repository';
import type { KeyEscrowRepository } from '../repositories/interfaces/key-escrow-repository';
import { TursoKeyEscrowRepository } from '../repositories/key-escrow-repository';
import { encryptKeyEscrow, isEscrowSecret } from './cipher';

export async function handleEscrowKey({
  env,
  auth: caller,
}: HandlerInput<
  Env,
  'POST /v1/sync/escrow-key',
  SyncCaller
>): Promise<Response> {
  const secret = env.KEY_ESCROW_SECRET;
  if (!secret || !isEscrowSecret(secret)) {
    return fail('not_configured');
  }

  const db = syncDb(env);
  const identities: IdentityRepository = new TursoIdentityRepository(db);
  const escrow: KeyEscrowRepository = new TursoKeyEscrowRepository(db);
  const user = await identities.getOrCreateUser(caller.keyHash);
  const ciphertext = await encryptKeyEscrow(secret, caller.token, {
    userId: user.id,
    keyHash: caller.keyHash,
  });
  await escrow.setKeyEscrow(user.id, ciphertext);

  return Response.json({ ok: true } satisfies SyncOkResponse);
}

export async function handleEscrowKeyDelete({
  env,
  auth: { keyHash },
}: HandlerInput<
  Env,
  'DELETE /v1/sync/escrow-key',
  SyncCaller
>): Promise<Response> {
  const db = syncDb(env);
  const identities: IdentityRepository = new TursoIdentityRepository(db);
  const escrow: KeyEscrowRepository = new TursoKeyEscrowRepository(db);
  const user = await identities.getOrCreateUser(keyHash);
  await escrow.setKeyEscrow(user.id, null);

  return Response.json({ ok: true } satisfies SyncOkResponse);
}
