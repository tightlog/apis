import type {
  AttestErrorCode,
  MediaExtension,
  RequestErrorCode,
} from '@tightlog/worker-utils/contract';
import { bytesToHex } from '@tightlog/common/encoding';
import {
  isMediaExtension,
  mediaContentType,
} from '@tightlog/worker-utils/contract';
import {
  BAIT_TEXT_MAX,
  METHOD_TEXT_MAX,
  SPECIES_NAME_MAX,
  SPOT_NAME_MAX,
} from '@tightlog/common/text-limits';
import { z } from 'zod';

declare const brand: unique symbol;
type Brand<T, B extends string> = T & { readonly [brand]: B };

export type EpochMs = Brand<number, 'epoch-ms'>;

export type IsoInstant = Brand<string, 'iso-instant'>;

export type SyncKey = Brand<string, 'sync-key'>;

export function epochMs(value: number): EpochMs {
  // SAFETY: the brand is a type-only tag, and the caller states the value is epoch milliseconds.
  return value as EpochMs;
}

export function isoInstant(value: string): IsoInstant {
  // SAFETY: the brand is a type-only tag, and the caller states the value is an ISO 8601 instant.
  return value as IsoInstant;
}

export const SYNC_KEY_PREFIX = 'logbook-key-';

export const SYNC_KEY_BYTES = 32;

const HEX_256_BIT = new RegExp(`^[0-9a-f]{${SYNC_KEY_BYTES * 2}}$`);

export function syncKeyFromBytes(bytes: Uint8Array): SyncKey {
  // SAFETY: the prefix plus hex bytes is the sync key format isSyncKey checks.
  return `${SYNC_KEY_PREFIX}${bytesToHex(bytes)}` as SyncKey;
}

export function isSyncKey(token: string): token is SyncKey {
  return (
    token.startsWith(SYNC_KEY_PREFIX) &&
    HEX_256_BIT.test(token.slice(SYNC_KEY_PREFIX.length))
  );
}

export function isSyncIdentityId(value: string): boolean {
  return HEX_256_BIT.test(value);
}

export const SCHEMA_VERSION_HEADER = 'x-tightlog-schema-version';

export const SYNC_SCHEMA_VERSION = 1;

export function isOutdatedSchemaVersion(header: string | null): boolean {
  if (header === null) {
    return false;
  }

  const version = Number(header);
  return !Number.isInteger(version) || version < SYNC_SCHEMA_VERSION;
}

export const SYNC_SINCE_PARAM = 'since';

export const SYNC_AFTER_PARAM = 'after';

export const SYNC_PUSH_MAX_ROWS = 500;

export const SYNC_PUSH_MAX_BYTES = 1024 * 1024;

export const SYNC_TEXT_MAX = 10_000;

export const SYNC_MEDIA_STATUS_MAX_NAMES = 500;

export const SYNC_MEDIA_MAX_BYTES = 100 * 1024 * 1024;

export const MAX_CATCH_MEDIA = 6;

export const MAX_RIG_MEDIA = 12;

export const SYNC_MEDIA_QUOTA_BYTES = 2 * 1024 * 1024 * 1024;

export const SYNC_MEDIA_QUOTA_OBJECTS = 2_000;

export type MediaQuotaCode = 'media_quota_bytes' | 'media_quota_objects';

export interface MediaUsage {
  bytes: number;
  objects: number;
}

export function mediaQuotaExceeded(
  usage: MediaUsage,
  addedBytes: number,
): MediaQuotaCode | null {
  if (usage.objects >= SYNC_MEDIA_QUOTA_OBJECTS) {
    return 'media_quota_objects';
  }

  if (usage.bytes + addedBytes > SYNC_MEDIA_QUOTA_BYTES) {
    return 'media_quota_bytes';
  }

  return null;
}

export function isMediaQuotaCode(value: string): value is MediaQuotaCode {
  return value === 'media_quota_bytes' || value === 'media_quota_objects';
}

export const ADOPT_PURCHASE_PATH = '/v1/sync/adopt-purchase';

export function adoptPurchaseChallenge(
  appUserId: string,
  keyHash: string,
): string {
  return `POST\n${ADOPT_PURCHASE_PATH}\n${appUserId}\n${keyHash}`;
}

export interface RegisterBody {
  deviceId: string;
  platform?: string;
  model?: string;
  osName?: string;
  osVersion?: string;
  appVersion?: string;
  anglerName?: string;
  clerkToken?: string;
  revenueCatAppUserId?: string;
}

export interface RegisterResponse {
  userId: string;
  hasKeyEscrow: boolean;
}

export interface AdoptPurchaseResponse {
  userId: string;
}

export interface MediaPutResponse {
  basename: string;
  bytes: number;
}

export interface SyncOkResponse {
  ok: true;
}

export interface AdoptPurchaseBody {
  appUserId: string;
  storeTransactionId: string;
}

export interface IdentitySummary {
  known: boolean;
  catches: number;
}

export interface PullResponse<Row> {
  items: Row[];
  nextSince?: number | null;
  cursor?: number;
  hasMore?: boolean;
}

export interface PushBody<Row> {
  items: Row[];
}

export interface MediaStatusBody {
  names: string[];
}

export interface MediaStatusResponse {
  missing: string[];
  usage?: MediaUsage;
}

const RECOVERY_NOTICE_KINDS = ['account_relinked'] as const;

export type RecoveryNoticeKind = (typeof RECOVERY_NOTICE_KINDS)[number];

const RECOVERY_NOTICE_KIND_SET: ReadonlySet<string> = new Set(
  RECOVERY_NOTICE_KINDS,
);

export function isRecoveryNoticeKind(
  value: string,
): value is RecoveryNoticeKind {
  return RECOVERY_NOTICE_KIND_SET.has(value);
}

export interface RecoveryNotice {
  id: string;
  kind: RecoveryNoticeKind;
  createdAt: string;
}

export interface RecoveryNoticesResponse {
  items: RecoveryNotice[];
}

export interface RecoveryNoticesAckBody {
  ids: string[];
}

export type SyncErrorCode =
  | AttestErrorCode
  | RequestErrorCode
  | MediaQuotaCode
  | 'app_user_id_required'
  | 'body_required'
  | 'checksum_mismatch'
  | 'clerk_linked_elsewhere'
  | 'existing_data'
  | 'invalid_app_user_id'
  | 'invalid_basename'
  | 'items_required'
  | 'media_quota_daily'
  | 'media_unavailable'
  | 'names_required'
  | 'no_active_entitlement'
  | 'no_linked_identity'
  | 'purchase_not_owned'
  | 'revenuecat_unreachable'
  | 'schema_outdated'
  | 'sync_boundary_overflow'
  | 'too_many_names'
  | 'too_many_rows'
  | 'transaction_required'
  | 'unknown_customer'
  | 'unknown_table'
  | 'upload_failed';

export interface SyncErrorBody {
  error: SyncErrorCode;
}

export type SyncField =
  | { type: 'text'; max?: number }
  | { type: 'textOrNull' }
  | { type: 'number' }
  | { type: 'boolean'; fallback: boolean }
  | { type: 'integer'; min: number; max: number; fallback: number }
  | { type: 'oneOf'; values: readonly string[]; fallback: string };

export const CATCH_QUANTITY_MIN = 1;
export const CATCH_QUANTITY_MAX = 999;

const text = { type: 'text' } as const;
const textOrNull = { type: 'textOrNull' } as const;
const number = { type: 'number' } as const;
const flag = { type: 'boolean', fallback: false } as const;
const speciesText = { type: 'text', max: SPECIES_NAME_MAX } as const;
const spotNameText = { type: 'text', max: SPOT_NAME_MAX } as const;
const baitText = { type: 'text', max: BAIT_TEXT_MAX } as const;
const methodText = { type: 'text', max: METHOD_TEXT_MAX } as const;

export const SYNC_ROW_FIELDS = {
  spots: {
    name: spotNameText,
    waterType: text,
    waterBody: textOrNull,
    latitude: number,
    longitude: number,
    notes: text,
    gaugeId: textOrNull,
    gaugeName: textOrNull,
    alertAboveM: number,
    alertBelowM: number,
    createdAt: text,
  },
  sessions: {
    name: textOrNull,
    startedAt: text,
    endedAt: textOrNull,
    notes: text,
    rodCount: number,
    setup: text,
    spotId: textOrNull,
    pegId: textOrNull,
    peg: text,
    swim: text,
    weather: text,
    airTempC: number,
    windKph: number,
    pressureHpa: number,
    competitionId: textOrNull,
    section: text,
    matchTotalKg: number,
    matchRank: number,
    matchSectionRank: number,
    matchFieldSize: number,
    matchDnw: flag,
    matchPoints: number,
    riverLevelM: number,
    riverTrend: textOrNull,
    timeZone: textOrNull,
    createdAt: text,
  },
  catches: {
    species: speciesText,
    weightKg: number,
    lengthCm: number,
    caughtAt: text,
    timeUnknown: flag,
    spotId: textOrNull,
    sessionId: textOrNull,
    method: methodText,
    weather: text,
    airTempC: number,
    windKph: number,
    pressureHpa: number,
    latitude: number,
    longitude: number,
    released: flag,
    landed: { type: 'boolean', fallback: true },
    pinned: flag,
    bait: baitText,
    hookBait: baitText,
    pegId: textOrNull,
    peg: text,
    swim: text,
    depthM: number,
    distanceM: number,
    rigId: textOrNull,
    quantity: {
      type: 'integer',
      min: CATCH_QUANTITY_MIN,
      max: CATCH_QUANTITY_MAX,
      fallback: CATCH_QUANTITY_MIN,
    },
    riverLevelM: number,
    riverTrend: textOrNull,
    notes: text,
    createdAt: text,
  },
  catch_media: {
    catchId: text,
    basename: text,
    kind: { type: 'oneOf', values: ['photo', 'video'], fallback: 'photo' },
    position: {
      type: 'integer',
      min: 0,
      max: MAX_CATCH_MEDIA - 1,
      fallback: 0,
    },
    createdAt: text,
  },
  session_events: {
    sessionId: text,
    kind: text,
    at: text,
    line: text,
    note: text,
    converted: flag,
    createdAt: text,
  },
  pegs: {
    spotId: text,
    name: text,
    section: text,
    notes: text,
    depthM: number,
    distanceM: number,
    createdAt: text,
  },
  rigs: {
    name: text,
    rod: text,
    reel: text,
    line: text,
    hook: text,
    bait: baitText,
    notes: text,
    hookSize: textOrNull,
    hooklengthCm: number,
    lineLb: number,
    hooklengthLb: number,
    feederG: number,
    floatG: number,
    poleM: number,
    createdAt: text,
  },
  rig_media: {
    rigId: text,
    basename: text,
    position: {
      type: 'integer',
      min: 0,
      max: MAX_RIG_MEDIA - 1,
      fallback: 0,
    },
    createdAt: text,
  },
  session_plans: {
    planDate: text,
    spotId: textOrNull,
    pegId: textOrNull,
    windowStart: textOrNull,
    windowEnd: textOrNull,
    method: text,
    bait: text,
    rigId: textOrNull,
    tryKey: text,
    tryParams: text,
    rateLow: number,
    rateHigh: number,
    basisJson: text,
    sessionId: textOrNull,
    verdictJson: textOrNull,
    scoredAt: textOrNull,
    createdAt: text,
  },
} as const satisfies Record<string, Record<string, SyncField>>;

export type SyncTableName = keyof typeof SYNC_ROW_FIELDS;

// SAFETY: SyncTableName is defined as the keys of SYNC_ROW_FIELDS.
export const SYNC_TABLE_NAMES = Object.keys(
  SYNC_ROW_FIELDS,
) as readonly SyncTableName[];

const TABLE_NAMES: ReadonlySet<string> = new Set(SYNC_TABLE_NAMES);

export function isSyncTableName(value: string): value is SyncTableName {
  return TABLE_NAMES.has(value);
}

interface SyncFieldValue {
  text: string;
  textOrNull: string | null;
  number: number | null;
  boolean: boolean;
  integer: number;
}

type SyncFieldValueOf<F> = F extends {
  type: 'oneOf';
  values: readonly (infer V)[];
}
  ? V
  : F extends { type: infer K extends keyof SyncFieldValue }
    ? SyncFieldValue[K]
    : never;

type SyncRowFields<T extends SyncTableName> = {
  -readonly [K in keyof (typeof SYNC_ROW_FIELDS)[T]]: SyncFieldValueOf<
    (typeof SYNC_ROW_FIELDS)[T][K]
  >;
};

interface SyncRowMeta {
  id: string;
  updatedAt: EpochMs;
  deletedAt: IsoInstant | null;
}

export type SyncTableRow<T extends SyncTableName> = SyncRowMeta &
  SyncRowFields<T>;

const CONTENT_ADDRESS_PATTERN = /^([a-f0-9]{64})\.([a-z0-9]{2,4})$/;

export function contentAddressedBasename(
  sha256Hex: string,
  ext: MediaExtension,
): string {
  return `${sha256Hex}.${ext}`;
}

export interface ContentAddressedBasename {
  sha256: string;
  contentType: string;
}

export function parseContentAddressedBasename(
  basename: string,
): ContentAddressedBasename | null {
  const match = CONTENT_ADDRESS_PATTERN.exec(basename);
  const sha256 = match?.[1];
  const ext = match?.[2];
  if (sha256 === undefined || ext === undefined || !isMediaExtension(ext)) {
    return null;
  }

  return { sha256, contentType: mediaContentType(basename) };
}

export const DIGEST_MODULUS = 1_000_000_007;

export interface TableDigest {
  count: number;
  hash: number;
}

export interface DigestResponse {
  tables: Record<SyncTableName, TableDigest>;
}

export function digestOf(stampsMs: Iterable<number>): TableDigest {
  let count = 0;
  let hash = 0;
  for (const stampMs of stampsMs) {
    count += 1;
    hash += stampMs % DIGEST_MODULUS;
  }

  return { count, hash };
}

const tableDigestSchema = z.object({ count: z.number(), hash: z.number() });

export const digestResponseSchema = z.object({
  tables: z.object(
    // SAFETY: the entries are built from SYNC_TABLE_NAMES.
    Object.fromEntries(
      SYNC_TABLE_NAMES.map(table => [table, tableDigestSchema]),
    ) as Record<SyncTableName, typeof tableDigestSchema>,
  ),
}) satisfies z.ZodType<DigestResponse>;

export function pullResponseSchema<Row extends z.ZodType>(row: Row) {
  return z.object({
    items: z.array(row),
    nextSince: z.number().nullable().exactOptional(),
    cursor: z.number().exactOptional(),
    hasMore: z.boolean().exactOptional(),
  });
}

export function pushBodySchema<Row extends z.ZodType>(row: Row) {
  return z.object({ items: z.array(row) });
}

export const registerResponseSchema = z.object({
  userId: z.string(),
  hasKeyEscrow: z.boolean(),
}) satisfies z.ZodType<RegisterResponse>;

export const identitySummarySchema = z.object({
  known: z.boolean(),
  catches: z.number(),
}) satisfies z.ZodType<IdentitySummary>;

export const mediaStatusResponseSchema = z.object({
  missing: z.array(z.string()),
  usage: z.object({ bytes: z.number(), objects: z.number() }).exactOptional(),
}) satisfies z.ZodType<MediaStatusResponse>;

export const recoveryNoticesResponseSchema = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      kind: z.string(),
      createdAt: z.string(),
    }),
  ),
});
