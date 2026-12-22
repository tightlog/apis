import type { DailyForecastResult } from '../../../validation/tool-results';
import { dayPressures } from '@tightlog/conditions/pressure';
import { wmoGroup } from '@tightlog/conditions/wmo';
import { PAST_DAYS } from '../constants';
import { FORECAST_UNITS, LOCAL_TIMES } from '../../../validation/tool-results';
import type { ForecastBody } from '../../types/open-meteo';
import { unavailable } from '../../../shared';

export function dailyForecastOf(
  body: ForecastBody | null,
): DailyForecastResult {
  const daily = body?.daily;
  const dates = daily?.time ?? [];
  if (!daily || dates.length <= PAST_DAYS) {
    return unavailable();
  }

  const pressures = dayPressures(dates, body?.hourly);

  return {
    available: true,
    timesAre: LOCAL_TIMES,
    units: FORECAST_UNITS,
    days: dates
      .map((date, index) => ({
        date,
        weather: wmoGroup(daily.weather_code?.[index]),
        temperatureMin: daily.temperature_2m_min?.[index] ?? null,
        temperatureMax: daily.temperature_2m_max?.[index] ?? null,
        windMax: daily.wind_speed_10m_max?.[index] ?? null,
        windFromDegrees: daily.wind_direction_10m_dominant?.[index] ?? null,
        rainChancePercent: daily.precipitation_probability_max?.[index] ?? null,
        sunrise: daily.sunrise?.[index] ?? null,
        sunset: daily.sunset?.[index] ?? null,
        pressure: pressures[index] ?? null,
      }))
      .slice(PAST_DAYS),
  };
}
