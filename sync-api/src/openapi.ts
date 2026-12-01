import {
  jsonSchema,
  openApiDocument,
} from '@tightlog/worker-utils/request/openapi/openapi';
import type {
  ApiRoute,
  OpenApiDocument,
} from '@tightlog/worker-utils/request/openapi/openapi';
import { z } from 'zod';
import { SYNC_SINCE_PARAM } from './http';
import { syncRowSchema } from './tables';
import { adoptPurchaseSchema } from './validation/adopt';
import { mediaStatusSchema } from './validation/media';
import { pushSchema } from './validation/push';
import { recoveryNoticesAckSchema } from './validation/recovery';
import { registerSchema } from './validation/register';

const KEY = ['syncKey'];

const ROUTES: ApiRoute[] = [
  {
    method: 'POST',
    path: '/attest/challenge',
    summary: 'Get an App Attest challenge',
    auth: [],
  },
  {
    method: 'POST',
    path: '/attest/register',
    summary: 'Register an App Attest key',
    auth: [],
  },
  {
    method: 'POST',
    path: '/v1/sync/register',
    summary: 'Register a sync identity for this key',
    auth: KEY,
    body: registerSchema,
  },
  {
    method: 'POST',
    path: '/v1/sync/adopt-purchase',
    summary: 'Move a purchase onto this sync identity',
    auth: ['syncKey', 'attest'],
    body: adoptPurchaseSchema,
  },
  {
    method: 'GET',
    path: '/v1/sync/identity',
    summary: 'Check whether a key names an existing identity',
    auth: KEY,
  },
  {
    method: 'POST',
    path: '/v1/sync/escrow-key',
    summary: 'Store the escrowed recovery key',
    auth: KEY,
  },
  {
    method: 'DELETE',
    path: '/v1/sync/escrow-key',
    summary: 'Delete the escrowed recovery key',
    auth: KEY,
  },
  {
    method: 'GET',
    path: '/v1/sync/recovery-notices',
    summary: 'Read recovery notices',
    auth: KEY,
  },
  {
    method: 'POST',
    path: '/v1/sync/recovery-notices/ack',
    summary: 'Acknowledge recovery notices',
    auth: KEY,
    body: recoveryNoticesAckSchema,
  },
  {
    method: 'POST',
    path: '/v1/sync/media/status',
    summary: 'Ask which media files the server already has',
    auth: KEY,
    body: mediaStatusSchema,
  },
  {
    method: 'PUT',
    path: '/v1/sync/media/:basename',
    summary: 'Upload a media file',
    auth: KEY,
    bodyType: 'application/octet-stream',
  },
  {
    method: 'GET',
    path: '/v1/sync/media/:basename',
    summary: 'Download a media file',
    auth: KEY,
  },
  {
    method: 'GET',
    path: '/v1/sync/:table',
    summary: 'Pull changed rows of a table',
    auth: KEY,
    query: z.object({ [SYNC_SINCE_PARAM]: z.string().optional() }),
  },
  {
    method: 'POST',
    path: '/v1/sync/:table',
    summary: 'Push changed rows of a table',
    auth: KEY,
    body: pushSchema,
  },
];

export const syncRoutes: readonly ApiRoute[] = ROUTES;

export function syncOpenApi(): OpenApiDocument {
  const doc = openApiDocument(
    {
      title: 'Tightlog sync API',
      version: '1',
      description: 'Private logbook sync: rows, media and recovery.',
    },
    {
      syncKey: {
        type: 'http',
        scheme: 'bearer',
        description: 'The device sync key.',
      },
      attest: {
        type: 'apiKey',
        in: 'header',
        name: 'x-attest-assertion',
        description:
          'App Attest (x-attest-key-id and x-attest-assertion) or Play Integrity (x-play-integrity and x-play-install-id).',
      },
    },
    ROUTES,
  );
  doc.components.schemas['SyncRow'] = jsonSchema(syncRowSchema);
  return doc;
}
