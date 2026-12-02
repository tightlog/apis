import { json } from '@tightlog/worker-utils/request/json';
import { syncError } from '../../errors';
import type { AdoptPurchaseResponse } from '../../http';
import type { SyncRepo } from '../../repo';
import type { SyncUser } from '../../types';

export async function adoptIdentity(
  repo: SyncRepo,
  linked: SyncUser,
  keyHash: string,
): Promise<Response> {
  if (linked.keyHash === keyHash) {
    return json<AdoptPurchaseResponse>({ userId: linked.id });
  }

  const current = await repo.getOrCreateUser(keyHash);
  if (await repo.userHasData(current.id)) {
    throw syncError('existing_data');
  }

  await repo.rekeyUser(linked, keyHash, current.id);
  return json<AdoptPurchaseResponse>({ userId: linked.id });
}
