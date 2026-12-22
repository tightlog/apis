import type {
  CurrentConditionsResult,
  DailyForecastResult,
  HourlyForecastResult,
  MarineConditionsResult,
  TidesResult,
} from '../../validation/tool-results';
import { HOURS_PER_DAY, PAST_DAYS } from './constants';
import {
  currentSeaFields,
  currentWeatherFields,
  dailyWeatherFields,
  hourlyPressureFields,
  hourlySeaLevelFields,
  hourlyWaveFields,
  hourlyWeatherFields,
  openMeteoCurrentSchema,
  openMeteoForecastSchema,
  openMeteoHourlySchema,
  openMeteoMarineNowSchema,
  openMeteoMarineSchema,
} from '../../validation/open-meteo';
import type {
  Coordinates,
  DailyForecastInput,
  HourlyForecastInput,
} from '../../validation/tool-inputs';
import { currentConditionsOf } from './utils/current-conditions-of';
import { dailyForecastOf } from './utils/daily-forecast-of';
import { hourlyForecastOf } from './utils/hourly-forecast-of';
import { marineConditionsOf } from './utils/marine-conditions-of';
import { tidesOf } from './utils/tides-of';
import { getOpenMeteo } from './utils/get-open-meteo';
import { openMeteoFields } from './utils/open-meteo-fields';

const TIDE_FORECAST_HOURS = 48;

const windSpeedInKmh = { wind_speed_unit: 'kmh' } as const;

const openMeteoService = {
  currentConditions: async (
    input: Coordinates,
  ): Promise<CurrentConditionsResult> => {
    const body = await getOpenMeteo(
      'forecast',
      input,
      {
        current: openMeteoFields(currentWeatherFields),
        ...windSpeedInKmh,
      },
      openMeteoCurrentSchema,
    );
    return currentConditionsOf(body);
  },

  hourlyForecast: async (
    input: HourlyForecastInput,
  ): Promise<HourlyForecastResult> => {
    const body = await getOpenMeteo(
      'forecast',
      input,
      {
        hourly: openMeteoFields(hourlyWeatherFields),
        forecast_days: input.dayOffset + 1,
        ...windSpeedInKmh,
      },
      openMeteoHourlySchema,
    );
    return hourlyForecastOf(body, input.dayOffset);
  },

  dailyForecast: async (
    input: DailyForecastInput,
  ): Promise<DailyForecastResult> => {
    const body = await getOpenMeteo(
      'forecast',
      input,
      {
        daily: openMeteoFields(dailyWeatherFields),
        hourly: openMeteoFields(hourlyPressureFields),
        past_days: PAST_DAYS,
        forecast_days: input.days,
        ...windSpeedInKmh,
      },
      openMeteoForecastSchema,
    );
    return dailyForecastOf(body);
  },

  tides: async (input: Coordinates): Promise<TidesResult> => {
    const body = await getOpenMeteo(
      'marine',
      input,
      {
        hourly: openMeteoFields(hourlySeaLevelFields),
        cell_selection: 'sea',
        forecast_hours: TIDE_FORECAST_HOURS,
      },
      openMeteoMarineSchema,
    );
    return tidesOf(body);
  },

  marineConditions: async (
    input: Coordinates,
  ): Promise<MarineConditionsResult> => {
    const body = await getOpenMeteo(
      'marine',
      input,
      {
        current: openMeteoFields(currentSeaFields),
        hourly: openMeteoFields(hourlyWaveFields),
        forecast_hours: HOURS_PER_DAY,
        cell_selection: 'sea',
      },
      openMeteoMarineNowSchema,
    );
    return marineConditionsOf(body);
  },
};

export default openMeteoService;
