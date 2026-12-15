import { isRevenueCatAppUserId } from '@tightlog/worker-utils/contract';
import {
  fetchSubscriber,
  hasActiveEntitlement,
  ownsActiveSubscription,
  revenueCatSettings,
} from '@tightlog/worker-utils/revenuecat';
import { fail } from '../../api';
import type { Env } from '../../env';
import { isStoreTransactionId } from './utils/is-store-transaction-id';

const revenueCatService = {
  // Any other id would let the first writer own purchase restore.
  canClaimRevenueCatId: (
    revenueCatAppUserId: string | null | undefined,
    keyHash: string,
    e2eAppUserId?: string | null,
  ): revenueCatAppUserId is string => {
    if (!revenueCatAppUserId || !isRevenueCatAppUserId(revenueCatAppUserId)) {
      return false;
    }

    if (revenueCatAppUserId === keyHash) {
      return true;
    }

    const e2eId = e2eAppUserId?.trim();
    return e2eId != null && e2eId.length > 0 && revenueCatAppUserId === e2eId;
  },

  verifyPurchaseIdentity: async (
    env: Env,
    appUserId: string,
    storeTransactionId: string,
    nowMs: number,
  ): Promise<void> => {
    if (!isRevenueCatAppUserId(appUserId)) {
      return fail('invalid_app_user_id');
    }

    if (!storeTransactionId || !isStoreTransactionId(storeTransactionId)) {
      return fail('transaction_required');
    }

    const settings = revenueCatSettings(env);
    if (!settings) {
      return fail('not_configured');
    }

    const lookup = await fetchSubscriber(settings.secretKey, appUserId);
    if (lookup.status === 'not_found') {
      return fail('unknown_customer');
    }

    if (lookup.status === 'unavailable') {
      return fail('revenuecat_unreachable');
    }

    if (!hasActiveEntitlement(lookup.subscriber, settings, nowMs)) {
      return fail('no_active_entitlement');
    }

    if (
      !ownsActiveSubscription(
        lookup.subscriber,
        storeTransactionId,
        settings,
        nowMs,
      )
    ) {
      return fail('purchase_not_owned');
    }
  },
};

export default revenueCatService;
