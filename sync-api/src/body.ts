import { withBody } from '@tightlog/worker-utils/request/body';
import type { z } from 'zod';

export function syncBody<Schema extends z.ZodType>(
  request: Request,
  schema: Schema,
  maxBytes: number,
  requireContentLength = false,
): Promise<z.output<Schema>> {
  return withBody(request, schema, {
    maxBytes,
    requireContentLength,
    error: 'invalid_request',
    status: 400,
  });
}
