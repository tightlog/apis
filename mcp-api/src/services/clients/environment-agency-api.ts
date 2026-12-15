import { Client } from '@tightlog/worker-utils/client';

export const environmentAgencyApi = new Client({
  name: 'environment-agency',
  baseURL: 'https://environment.data.gov.uk/flood-monitoring',
  timeoutMs: 10_000,
});
