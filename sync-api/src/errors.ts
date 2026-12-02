import type { AttestErrorCode } from '@tightlog/worker-utils/http/attest';
import type { RequestErrorCode } from '@tightlog/worker-utils/http/error-code';
import { errorFactory } from '@tightlog/worker-utils/request/error';
import type { SyncErrorCode } from './http';

type SyncOnlyErrorCode = Exclude<
  SyncErrorCode,
  AttestErrorCode | RequestErrorCode
>;

export const syncError = errorFactory({
  app_user_id_required: 400,
  body_required: 400,
  checksum_mismatch: 422,
  clerk_linked_elsewhere: 409,
  existing_data: 409,
  invalid_app_user_id: 400,
  invalid_basename: 400,
  items_required: 400,
  media_quota_bytes: 413,
  media_quota_daily: 429,
  media_quota_objects: 413,
  media_unavailable: 503,
  names_required: 400,
  no_active_entitlement: 403,
  no_linked_identity: 404,
  purchase_not_owned: 403,
  revenuecat_unreachable: 502,
  schema_outdated: 426,
  sync_boundary_overflow: 503,
  too_many_names: 413,
  too_many_rows: 413,
  transaction_required: 400,
  unknown_customer: 404,
  unknown_table: 404,
  upload_failed: 500,
  not_configured: 501,
  not_found: 404,
  unauthorized: 401,
} satisfies Record<
  SyncOnlyErrorCode | 'not_configured' | 'not_found' | 'unauthorized',
  number
>);
