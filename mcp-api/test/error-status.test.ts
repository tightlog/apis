import { expect, test } from 'vitest';
import { statuses } from '../src/api';

test('every mcp error code keeps its status', () => {
  expect(statuses).toEqual({
    attestation: 401,
    attestation_unavailable: 503,
    auth_unavailable: 503,
    bad_json: 400,
    body_unreadable: 400,
    content_length_required: 411,
    daily_limit: 429,
    forbidden: 403,
    internal_error: 500,
    invalid_path: 400,
    invalid_registration: 400,
    invalid_request: 400,
    not_configured: 503,
    not_found: 404,
    payload_too_large: 413,
    rate_limited: 429,
    unauthorized: 401,
    upstream_failed: 502,
  });
});
