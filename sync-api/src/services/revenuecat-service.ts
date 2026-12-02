import {
  fetchSubscriber,
  hasActiveEntitlement,
  ownsActiveSubscription,
  revenueCatSettings,
} from '@tightlog/worker-utils/services/revenuecat';
import { isRevenueCatAppUserId, isStoreTransactionId } from '../revenuecat';
import type { Env } from '../types';
import { syncError } from '../errors';

const LOOKUP_TIMEOUT_MS = 5000;

export const revenueCatService = {
  verifyPurchaseIdentity: async (
    env: Env,
    appUserId: string,
    storeTransactionId: string,
    nowMs: number,
  ): Promise<void> => {
    if (!isRevenueCatAppUserId(appUserId)) {
      throw syncError('invalid_app_user_id');
    }

    if (!storeTransactionId || !isStoreTransactionId(storeTransactionId)) {
      throw syncError('transaction_required');
    }

    const settings = revenueCatSettings(env);
    if (!settings) {
      throw syncError('not_configured');
    }

    const lookup = await fetchSubscriber(
      settings.secretKey,
      appUserId,
      LOOKUP_TIMEOUT_MS,
    );
    if (lookup.status === 'not_found') {
      throw syncError('unknown_customer');
    }

    if (lookup.status === 'unavailable') {
      throw syncError('revenuecat_unreachable');
    }

    if (!hasActiveEntitlement(lookup.subscriber, settings, nowMs)) {
      throw syncError('no_active_entitlement');
    }

    if (
      !ownsActiveSubscription(
        lookup.subscriber,
        storeTransactionId,
        settings,
        nowMs,
      )
    ) {
      throw syncError('purchase_not_owned');
    }
  },
};
