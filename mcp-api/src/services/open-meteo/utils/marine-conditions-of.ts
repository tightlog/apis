import { MARINE_UNITS } from '../../../validation/tool-results';
import type { MarineConditionsResult } from '../../../validation/tool-results';
import type { MarineNowBody } from '../../types/open-meteo';
import { unavailable } from '../../../shared';

export function marineConditionsOf(
  body: MarineNowBody | null,
): MarineConditionsResult {
  const now = body?.current;
  if (now?.wave_height == null && now?.sea_surface_temperature == null) {
    return unavailable('no sea nearby');
  }

  const nextDay = (body?.hourly?.wave_height ?? []).filter(
    (height): height is number => height != null,
  );

  return {
    available: true,
    units: MARINE_UNITS,
    time: now.time ?? null,
    waveHeight: now.wave_height ?? null,
    wavePeriod: now.wave_period ?? null,
    waveFromDegrees: now.wave_direction ?? null,
    swellHeight: now.swell_wave_height ?? null,
    seaTemperature: now.sea_surface_temperature ?? null,
    maxWaveHeightNext24h: nextDay.length > 0 ? Math.max(...nextDay) : null,
  };
}
