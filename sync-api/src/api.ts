import {
  clientIpKey,
  createApi,
  enforceRateLimit,
  requestBearerToken,
} from '@tightlog/worker-utils/api';
import type { Gate, SecurityRequirement } from '@tightlog/worker-utils/api';
import { sha256HexOfText } from '@tightlog/common/encoding';
import type { Env } from './env';
import {
  isOutdatedSchemaVersion,
  isSyncKey,
  isSyncTableName,
  SCHEMA_VERSION_HEADER,
} from './http';
import type { SyncErrorCode, SyncTableName } from './http';

export const META_BODY_MAX_BYTES = 32 * 1024;

export const { endpoint, fail, gate, statuses, worker } = createApi<
  Env,
  SyncErrorCode
>({
  name: 'sync',
  errors: {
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
  },
});

export interface SyncCaller {
  token: string;
  keyHash: string;
}

export interface TableCaller extends SyncCaller {
  table: SyncTableName;
}

export const SYNC_KEY: SecurityRequirement = {
  name: 'syncKey',
  scheme: {
    type: 'http',
    scheme: 'bearer',
    description: 'The device sync key.',
  },
};

function requestSyncKey(request: Request): string | null {
  const token = requestBearerToken(request);
  return token && isSyncKey(token) ? token : null;
}

export function requireSchemaVersion(request: Request): void {
  if (isOutdatedSchemaVersion(request.headers.get(SCHEMA_VERSION_HEADER))) {
    fail('schema_outdated');
  }
}

export async function requireSyncCaller(
  request: Request,
  env: Env,
  limiter: RateLimit | undefined,
): Promise<SyncCaller> {
  await enforceRateLimit(env.SYNC_IP_RATE_LIMITER, clientIpKey(request));

  const token = requestSyncKey(request);
  if (!token) {
    return fail('unauthorized');
  }

  const keyHash = await sha256HexOfText(token);
  await enforceRateLimit(limiter, keyHash);
  return { token, keyHash };
}

export function syncKeyGate(
  limiter: (env: Env) => RateLimit | undefined,
  extraSecurity: readonly SecurityRequirement[] = [],
): Gate<Env, SyncCaller> {
  return gate([SYNC_KEY, ...extraSecurity], ({ request, env }) =>
    requireSyncCaller(request, env, limiter(env)),
  );
}

function requireCurrentSchemaCaller(
  request: Request,
  env: Env,
): Promise<SyncCaller> {
  requireSchemaVersion(request);
  return requireSyncCaller(request, env, env.SYNC_RATE_LIMITER);
}

export const currentSchemaCaller = gate(SYNC_KEY, ({ request, env }) =>
  requireCurrentSchemaCaller(request, env),
);

export const currentSchemaTableCaller = gate(
  SYNC_KEY,
  async ({ request, env, params }): Promise<TableCaller> => {
    const caller = await requireCurrentSchemaCaller(request, env);
    const { table } = params;
    if (table === undefined || !isSyncTableName(table)) {
      return fail('unknown_table');
    }

    return { ...caller, table };
  },
);
