import { dayPressures } from '@tightlog/conditions/pressure';
import {
  firstNumber,
  firstString,
  riverTrend,
} from '@tightlog/conditions/river';
import type { EaReading, EaStation } from '@tightlog/conditions/river';
import { findTideExtremes, tidePointsOf } from '@tightlog/conditions/tides';
import { wmoGroup } from '@tightlog/conditions/wmo';
import { z } from 'zod';
import type { CurrentConditionsResult } from '../http';
import { unavailable } from './unavailable';

const reading = z.number().nullable().optional();

const readings = z.array(z.number().nullable()).optional();

const timeList = z.array(z.string()).optional();

export const openMeteoCurrentSchema = z.object({
  current: z
    .object({
      time: z.string().optional(),
      is_day: reading,
      temperature_2m: reading,
      apparent_temperature: reading,
      precipitation: reading,
      weather_code: reading,
      cloud_cover: reading,
      surface_pressure: reading,
      wind_speed_10m: reading,
      wind_direction_10m: reading,
      wind_gusts_10m: reading,
    })
    .optional(),
});

export const openMeteoHourlySchema = z.object({
  hourly: z
    .object({
      time: timeList,
      weather_code: readings,
      temperature_2m: readings,
      precipitation_probability: readings,
      cloud_cover: readings,
      surface_pressure: readings,
      wind_speed_10m: readings,
      wind_direction_10m: readings,
      wind_gusts_10m: readings,
    })
    .optional(),
});

export const openMeteoForecastSchema = z.object({
  daily: z
    .object({
      time: timeList,
      weather_code: readings,
      temperature_2m_max: readings,
      temperature_2m_min: readings,
      wind_speed_10m_max: readings,
      wind_direction_10m_dominant: readings,
      precipitation_probability_max: readings,
      sunrise: z.array(z.string().nullable()).optional(),
      sunset: z.array(z.string().nullable()).optional(),
    })
    .optional(),
  hourly: z.object({ time: timeList, surface_pressure: readings }).optional(),
});

export const openMeteoMarineSchema = z.object({
  hourly: z
    .object({ time: timeList, sea_level_height_msl: readings })
    .optional(),
});

export const openMeteoMarineNowSchema = z.object({
  current: z
    .object({
      time: z.string().optional(),
      wave_height: reading,
      wave_period: reading,
      wave_direction: reading,
      swell_wave_height: reading,
      sea_surface_temperature: reading,
    })
    .optional(),
  hourly: z.object({ wave_height: readings }).optional(),
});

export const HOURS_PER_DAY = 24;

export const TIDE_FORECAST_HOURS = 48;

export const PAST_DAYS = 1;

const LOCAL_TIMES = 'local time at the angler';

export const windSpeedInKmh = { wind_speed_unit: 'kmh' } as const;

const FORECAST_UNITS = {
  temperature: '°C',
  wind: 'km/h',
  pressure: 'hPa',
} as const;

type CurrentBody = z.output<typeof openMeteoCurrentSchema>;

type HourlyBody = z.output<typeof openMeteoHourlySchema>;

type ForecastBody = z.output<typeof openMeteoForecastSchema>;

type MarineBody = z.output<typeof openMeteoMarineSchema>;

type MarineNowBody = z.output<typeof openMeteoMarineNowSchema>;

export function currentConditionsOf(
  body: CurrentBody | null,
): CurrentConditionsResult {
  const now = body?.current;
  if (!now?.time) {
    return unavailable();
  }

  return {
    available: true,
    units: { ...FORECAST_UNITS, rain: 'mm' },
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

export function hourlyForecastOf(body: HourlyBody | null, dayOffset: number) {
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

export function dailyForecastOf(body: ForecastBody | null) {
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

export function tidesOf(body: MarineBody | null) {
  const times = body?.hourly?.time ?? [];
  const heights = body?.hourly?.sea_level_height_msl ?? [];
  if (!heights.some(height => height != null)) {
    return unavailable('no sea nearby');
  }

  // Open-Meteo gives local times with no offset. Read them as UTC so the
  // turns keep the local wall clock whatever zone the runtime is in.
  const points = tidePointsOf(
    times.map(time => `${time}Z`),
    heights,
  );

  return {
    available: true,
    timesAre: LOCAL_TIMES,
    turns: findTideExtremes(points).map(({ time, kind, heightM }) => ({
      time: time.slice(0, 16),
      kind,
      heightM,
    })),
  };
}

export function marineConditionsOf(body: MarineNowBody | null) {
  const now = body?.current;
  if (now?.wave_height == null && now?.sea_surface_temperature == null) {
    return unavailable('no sea nearby');
  }

  const nextDay = (body?.hourly?.wave_height ?? []).filter(
    (height): height is number => height != null,
  );

  return {
    available: true,
    units: { height: 'm', period: 's', temperature: '°C' },
    time: now.time ?? null,
    waveHeight: now.wave_height ?? null,
    wavePeriod: now.wave_period ?? null,
    waveFromDegrees: now.wave_direction ?? null,
    swellHeight: now.swell_wave_height ?? null,
    seaTemperature: now.sea_surface_temperature ?? null,
    maxWaveHeightNext24h: nextDay.length > 0 ? Math.max(...nextDay) : null,
  };
}

export function eaRiverLevelOf(station: EaStation, eaReadings: EaReading[]) {
  const levels = eaReadings.flatMap(eaReading => {
    const value = firstNumber(eaReading.value);
    return value != null && eaReading.dateTime != null
      ? [{ value, dateTime: eaReading.dateTime }]
      : [];
  });
  const latest = levels[0];
  const oldest = levels.at(-1);
  if (!latest || !oldest) {
    return unavailable('the gauge has no recent readings');
  }

  const change = latest.value - oldest.value;

  return {
    available: true,
    station: firstString(station.label),
    river: station.riverName ?? null,
    levelM: latest.value,
    readAt: latest.dateTime,
    trend: riverTrend(oldest.value, latest.value),
    changeM: Math.round(change * 100) / 100,
    since: oldest.dateTime,
  };
}
