import { EA_FLOOD_MONITORING_URL } from '@tightlog/conditions/ea';
import { RIVER_CLIENT_POLICY } from '@tightlog/conditions/river';
import { Client } from '@tightlog/worker-utils/client';
import { UPSTREAM } from './constants';

export const environmentAgencyApi = new Client({
  name: 'environment-agency',
  baseURL: EA_FLOOD_MONITORING_URL,
  ...UPSTREAM,
  ...RIVER_CLIENT_POLICY,
});
