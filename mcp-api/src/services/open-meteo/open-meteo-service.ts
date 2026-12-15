import type { CurrentConditionsResult } from '../../http';
import {
  currentConditionsOf,
  dailyForecastOf,
  HOURS_PER_DAY,
  hourlyForecastOf,
  marineConditionsOf,
  openMeteoCurrentSchema,
  openMeteoForecastSchema,
  openMeteoHourlySchema,
  openMeteoMarineNowSchema,
  openMeteoMarineSchema,
  PAST_DAYS,
  TIDE_FORECAST_HOURS,
  tidesOf,
  windSpeedInKmh,
} from '../../tools/tool-results';
import type {
  Coordinates,
  DailyForecastInput,
  HourlyForecastInput,
} from '../../tools/schema';
import { getOpenMeteo } from './utils/get-open-meteo';

const openMeteoService = {
  currentConditions: async (
    input: Coordinates,
  ): Promise<CurrentConditionsResult> => {
    const body = await getOpenMeteo(
      'forecast',
      input,
      {
        current: [
          'is_day',
          'temperature_2m',
          'apparent_temperature',
          'precipitation',
          'weather_code',
          'cloud_cover',
          'surface_pressure',
          'wind_speed_10m',
          'wind_direction_10m',
          'wind_gusts_10m',
        ],
        ...windSpeedInKmh,
      },
      openMeteoCurrentSchema,
    );
    return currentConditionsOf(body);
  },

  hourlyForecast: async (input: HourlyForecastInput) => {
    const body = await getOpenMeteo(
      'forecast',
      input,
      {
        hourly: [
          'weather_code',
          'temperature_2m',
          'precipitation_probability',
          'cloud_cover',
          'surface_pressure',
          'wind_speed_10m',
          'wind_direction_10m',
          'wind_gusts_10m',
        ],
        forecast_days: input.dayOffset + 1,
        ...windSpeedInKmh,
      },
      openMeteoHourlySchema,
    );
    return hourlyForecastOf(body, input.dayOffset);
  },

  dailyForecast: async (input: DailyForecastInput) => {
    const body = await getOpenMeteo(
      'forecast',
      input,
      {
        daily: [
          'weather_code',
          'temperature_2m_max',
          'temperature_2m_min',
          'wind_speed_10m_max',
          'wind_direction_10m_dominant',
          'precipitation_probability_max',
          'sunrise',
          'sunset',
        ],
        hourly: 'surface_pressure',
        past_days: PAST_DAYS,
        forecast_days: input.days,
        ...windSpeedInKmh,
      },
      openMeteoForecastSchema,
    );
    return dailyForecastOf(body);
  },

  tides: async (input: Coordinates) => {
    const body = await getOpenMeteo(
      'marine',
      input,
      {
        hourly: 'sea_level_height_msl',
        cell_selection: 'sea',
        forecast_hours: TIDE_FORECAST_HOURS,
      },
      openMeteoMarineSchema,
    );
    return tidesOf(body);
  },

  marineConditions: async (input: Coordinates) => {
    const body = await getOpenMeteo(
      'marine',
      input,
      {
        current: [
          'wave_height',
          'wave_period',
          'wave_direction',
          'swell_wave_height',
          'sea_surface_temperature',
        ],
        hourly: 'wave_height',
        forecast_hours: HOURS_PER_DAY,
        cell_selection: 'sea',
      },
      openMeteoMarineNowSchema,
    );
    return marineConditionsOf(body);
  },
};

export default openMeteoService;
