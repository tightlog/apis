import {
  asArray,
  eaReadingsUrl,
  eaStationsUrl,
  firstNumber,
  firstString,
  nearestLevelGauge,
  RIVER_GAUGE_SEARCH_KM,
  riverTrend,
} from '@tightlog/conditions/river';
import type { EaItems, EaReading, EaStation } from '@tightlog/conditions/river';
import { getJson } from '../utils/getJson';
import { unavailable } from '../utils/unavailable';
import type { Coordinates } from '../validation/tools';

async function getEa<Item>(url: string): Promise<Item[]> {
  const body = await getJson<EaItems<Item>>(url);
  return asArray(body?.items);
}

export const environmentAgencyService = {
  riverLevel: async (input: Coordinates) => {
    const stations = await getEa<EaStation>(eaStationsUrl(input));
    const nearest = nearestLevelGauge(stations, input);
    if (!nearest) {
      return unavailable(
        `no river gauge within ${RIVER_GAUGE_SEARCH_KM} km (Environment Agency covers England only)`,
      );
    }

    const readings = (
      await getEa<EaReading>(eaReadingsUrl(nearest.measure['@id']))
    ).flatMap(reading => {
      const value = firstNumber(reading.value);
      return value != null && reading.dateTime != null
        ? [{ value, dateTime: reading.dateTime }]
        : [];
    });
    const latest = readings[0];
    const oldest = readings.at(-1);
    if (!latest || !oldest) {
      return unavailable('the gauge has no recent readings');
    }

    const change = latest.value - oldest.value;

    return {
      available: true,
      station: firstString(nearest.station.label),
      river: nearest.station.riverName ?? null,
      levelM: latest.value,
      readAt: latest.dateTime,
      trend: riverTrend(oldest.value, latest.value),
      changeM: Math.round(change * 100) / 100,
      since: oldest.dateTime,
    };
  },
};
