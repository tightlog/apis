import { z } from 'zod';

const reading = z.number().nullable().optional();

const readings = z.array(z.number().nullable()).optional();

const timeList = z.array(z.string()).optional();

export const currentWeatherFields = z.object({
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
});

export const hourlyWeatherFields = z.object({
  time: timeList,
  weather_code: readings,
  temperature_2m: readings,
  precipitation_probability: readings,
  cloud_cover: readings,
  surface_pressure: readings,
  wind_speed_10m: readings,
  wind_direction_10m: readings,
  wind_gusts_10m: readings,
});

export const dailyWeatherFields = z.object({
  time: timeList,
  weather_code: readings,
  temperature_2m_max: readings,
  temperature_2m_min: readings,
  wind_speed_10m_max: readings,
  wind_direction_10m_dominant: readings,
  precipitation_probability_max: readings,
  sunrise: z.array(z.string().nullable()).optional(),
  sunset: z.array(z.string().nullable()).optional(),
});

export const hourlyPressureFields = z.object({
  time: timeList,
  surface_pressure: readings,
});

export const hourlySeaLevelFields = z.object({
  time: timeList,
  sea_level_height_msl: readings,
});

export const currentSeaFields = z.object({
  time: z.string().optional(),
  wave_height: reading,
  wave_period: reading,
  wave_direction: reading,
  swell_wave_height: reading,
  sea_surface_temperature: reading,
});

export const hourlyWaveFields = z.object({ wave_height: readings });

export const openMeteoCurrentSchema = z.object({
  current: currentWeatherFields.optional(),
});

export const openMeteoHourlySchema = z.object({
  hourly: hourlyWeatherFields.optional(),
});

export const openMeteoForecastSchema = z.object({
  daily: dailyWeatherFields.optional(),
  hourly: hourlyPressureFields.optional(),
});

export const openMeteoMarineSchema = z.object({
  hourly: hourlySeaLevelFields.optional(),
});

export const openMeteoMarineNowSchema = z.object({
  current: currentSeaFields.optional(),
  hourly: hourlyWaveFields.optional(),
});
