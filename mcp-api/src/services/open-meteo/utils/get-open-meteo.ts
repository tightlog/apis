import type { z } from 'zod';
import type { Coordinates } from '../../../validation/tool-inputs';
import { openMeteoApi, openMeteoMarineApi } from '../../clients/open-meteo-api';

const OPEN_METEO_APIS = {
  forecast: { client: openMeteoApi, path: 'forecast', noDataStatuses: [404] },
  marine: {
    client: openMeteoMarineApi,
    path: 'marine',
    noDataStatuses: [400, 404],
  },
} as const;

function openMeteoQuery(
  { latitude, longitude }: Coordinates,
  params: Record<string, string | number | readonly string[]>,
): string {
  return Object.entries({
    latitude,
    longitude,
    ...params,
    timezone: 'auto',
  })
    .map(([key, value]) => `${key}=${String(value)}`)
    .join('&');
}

export function getOpenMeteo<Schema extends z.ZodType>(
  api: keyof typeof OPEN_METEO_APIS,
  coordinates: Coordinates,
  params: Record<string, string | number | readonly string[]>,
  schema: Schema,
): Promise<z.output<Schema> | null> {
  const { client, path, noDataStatuses } = OPEN_METEO_APIS[api];
  return client.get(`${path}?${openMeteoQuery(coordinates, params)}`, {
    schema,
    nullOn: noDataStatuses,
  });
}
