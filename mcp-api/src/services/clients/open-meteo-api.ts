import { Client } from '@tightlog/worker-utils/client';
import { UPSTREAM } from './constants';

export const openMeteoApi = new Client({
  name: 'open-meteo',
  baseURL: 'https://api.open-meteo.com/v1',
  ...UPSTREAM,
});

export const openMeteoMarineApi = new Client({
  name: 'open-meteo',
  baseURL: 'https://marine-api.open-meteo.com/v1',
  ...UPSTREAM,
});
