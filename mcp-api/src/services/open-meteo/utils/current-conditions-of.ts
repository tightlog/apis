import { wmoGroup } from '@tightlog/conditions/wmo';
import type { CurrentConditionsResult } from '../../../shared';
import { CURRENT_CONDITIONS_UNITS } from '../../../validation/tool-results';
import type { CurrentBody } from '../../types/open-meteo';
import { unavailable } from '../../../shared';

export function currentConditionsOf(
  body: CurrentBody | null,
): CurrentConditionsResult {
  const now = body?.current;
  if (!now?.time) {
    return unavailable();
  }

  return {
    available: true,
    units: CURRENT_CONDITIONS_UNITS,
    time: now.time,
    daylight: now.is_day === 1,
    weather: wmoGroup(now.weather_code),
    temperature: now.temperature_2m ?? null,
    feelsLike: now.apparent_temperature ?? null,
    rainLastHour: now.precipitation ?? null,
    cloudCoverPercent: now.cloud_cover ?? null,
    pressure: now.surface_pressure ?? null,
    wind: now.wind_speed_10m ?? null,
    gusts: now.wind_gusts_10m ?? null,
    windFromDegrees: now.wind_direction_10m ?? null,
  };
}
