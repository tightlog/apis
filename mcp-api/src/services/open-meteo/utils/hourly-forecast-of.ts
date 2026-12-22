import type { HourlyForecastResult } from '../../../validation/tool-results';
import { wmoGroup } from '@tightlog/conditions/wmo';
import { HOURS_PER_DAY } from '../constants';
import { FORECAST_UNITS, LOCAL_TIMES } from '../../../validation/tool-results';
import type { HourlyBody } from '../../types/open-meteo';
import { unavailable } from '../../../shared';

export function hourlyForecastOf(
  body: HourlyBody | null,
  dayOffset: number,
): HourlyForecastResult {
  const hourly = body?.hourly;
  const from = dayOffset * HOURS_PER_DAY;
  const times = hourly?.time?.slice(from, from + HOURS_PER_DAY) ?? [];
  if (times.length === 0) {
    return unavailable();
  }

  return {
    available: true,
    timesAre: LOCAL_TIMES,
    units: FORECAST_UNITS,
    hours: times.map((time, index) => {
      const at = from + index;
      return {
        time,
        weather: wmoGroup(hourly?.weather_code?.[at]),
        temperature: hourly?.temperature_2m?.[at] ?? null,
        rainChancePercent: hourly?.precipitation_probability?.[at] ?? null,
        cloudCoverPercent: hourly?.cloud_cover?.[at] ?? null,
        pressure: hourly?.surface_pressure?.[at] ?? null,
        wind: hourly?.wind_speed_10m?.[at] ?? null,
        gusts: hourly?.wind_gusts_10m?.[at] ?? null,
        windFromDegrees: hourly?.wind_direction_10m?.[at] ?? null,
      };
    }),
  };
}
