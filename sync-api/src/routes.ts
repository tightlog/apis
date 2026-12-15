import { cron, json, noBody, stream } from '@tightlog/worker-utils/api';
import {
  attestEndpoints,
  attestSecurity,
  tursoAttestStoreFor,
} from '@tightlog/worker-utils/attest';
import { z } from 'zod';
import { handleAdoptPurchase } from './adopt/handler';
import { adoptPurchaseSchema } from './adopt/schema';
import {
  currentSchemaCaller,
  currentSchemaTableCaller,
  endpoint,
  META_BODY_MAX_BYTES,
  syncKeyGate,
  worker,
} from './api';
import type { Env } from './env';
import { handleEscrowKey, handleEscrowKeyDelete } from './escrow/handler';
import {
  ADOPT_PURCHASE_PATH,
  SYNC_AFTER_PARAM,
  SYNC_MEDIA_MAX_BYTES,
  SYNC_PUSH_MAX_BYTES,
  SYNC_SINCE_PARAM,
} from './http';
import { handleIdentityProbe, handleRegister } from './identity/handler';
import { registerSchema } from './identity/schema';
import { runMediaSweep } from './jobs/media-sweep';
import {
  mediaDownloader,
  mediaStatusReader,
  mediaUploader,
} from './media/gate';
import {
  handleMediaGet,
  handleMediaPut,
  handleMediaStatus,
} from './media/handler';
import { mediaStatusBodyLimit, mediaStatusSchema } from './media/schema';
import {
  handleRecoveryNoticesAck,
  handleRecoveryNoticesPull,
} from './recovery/handler';
import { recoveryNoticesAckSchema } from './recovery/schema';
import { handleDigest, handlePull, handlePush } from './rows/handler';
import { pushSchema } from './rows/schema';
import { syncRowSchema } from './rows/tables';

const syncKeyHolder = syncKeyGate(env => env.SYNC_RATE_LIMITER);

const adopter = syncKeyGate(env => env.ADOPT_RATE_LIMITER, [attestSecurity]);

export const routes = [
  ...attestEndpoints<Env>({ store: tursoAttestStoreFor }),
  endpoint('POST /v1/sync/register', {
    auth: syncKeyHolder,
    body: json(registerSchema, { maxBytes: META_BODY_MAX_BYTES }),
    docs: { summary: 'Register a sync identity for this key' },
    handle: handleRegister,
  }),
  endpoint(`POST ${ADOPT_PURCHASE_PATH}`, {
    auth: adopter,
    body: json(adoptPurchaseSchema, { maxBytes: META_BODY_MAX_BYTES }),
    docs: { summary: 'Move a purchase onto this sync identity' },
    handle: handleAdoptPurchase,
  }),
  endpoint('GET /v1/sync/identity', {
    auth: syncKeyHolder,
    body: noBody(),
    docs: { summary: 'Check whether a key names an existing identity' },
    handle: handleIdentityProbe,
  }),
  endpoint('POST /v1/sync/escrow-key', {
    auth: syncKeyHolder,
    body: noBody(),
    docs: { summary: 'Store the escrowed recovery key' },
    handle: handleEscrowKey,
  }),
  endpoint('DELETE /v1/sync/escrow-key', {
    auth: syncKeyHolder,
    body: noBody(),
    docs: { summary: 'Delete the escrowed recovery key' },
    handle: handleEscrowKeyDelete,
  }),
  endpoint('GET /v1/sync/recovery-notices', {
    auth: syncKeyHolder,
    body: noBody(),
    docs: { summary: 'Read recovery notices' },
    handle: handleRecoveryNoticesPull,
  }),
  endpoint('POST /v1/sync/recovery-notices/ack', {
    auth: syncKeyHolder,
    body: json(recoveryNoticesAckSchema, { maxBytes: META_BODY_MAX_BYTES }),
    docs: { summary: 'Acknowledge recovery notices' },
    handle: handleRecoveryNoticesAck,
  }),
  endpoint('POST /v1/sync/media/status', {
    auth: mediaStatusReader,
    body: json(mediaStatusSchema, { maxBytes: mediaStatusBodyLimit }),
    docs: { summary: 'Ask which media files the server already has' },
    handle: handleMediaStatus,
  }),
  endpoint('PUT /v1/sync/media/:basename', {
    auth: mediaUploader,
    body: stream({
      maxBytes: SYNC_MEDIA_MAX_BYTES,
      requireContentLength: true,
      contentType: 'application/octet-stream',
    }),
    docs: { summary: 'Upload a media file' },
    handle: handleMediaPut,
  }),
  endpoint('GET /v1/sync/media/:basename', {
    auth: mediaDownloader,
    body: noBody(),
    docs: { summary: 'Download a media file' },
    handle: handleMediaGet,
  }),
  endpoint('GET /v1/sync/digest', {
    auth: currentSchemaCaller,
    body: noBody(),
    docs: { summary: 'Per-table count and stamp digest of the live rows' },
    handle: handleDigest,
  }),
  endpoint('GET /v1/sync/:table', {
    auth: currentSchemaTableCaller,
    body: noBody(),
    docs: {
      summary: 'Pull changed rows of a table',
      query: z.object({
        [SYNC_AFTER_PARAM]: z.string().optional(),
        [SYNC_SINCE_PARAM]: z.string().optional(),
      }),
    },
    handle: handlePull,
  }),
  endpoint('POST /v1/sync/:table', {
    auth: currentSchemaTableCaller,
    body: json(pushSchema, {
      maxBytes: SYNC_PUSH_MAX_BYTES,
      requireContentLength: true,
    }),
    docs: { summary: 'Push changed rows of a table' },
    handle: handlePush,
  }),
];

export default worker({
  routes,
  docs: {
    title: 'Tightlog sync API',
    version: '1',
    description: 'Private logbook sync: rows, media and recovery.',
    schemas: { SyncRow: syncRowSchema },
  },
  crons: [
    cron(
      'sync-media-sweep',
      { checkinMargin: 10, maxRuntime: 15 },
      runMediaSweep,
    ),
  ],
});
