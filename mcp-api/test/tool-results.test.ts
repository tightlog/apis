import { describe, expect, test } from 'vitest';

import { currentConditionsOf } from '../src/services/open-meteo/utils/current-conditions-of';
import { dailyForecastOf } from '../src/services/open-meteo/utils/daily-forecast-of';
import { hourlyForecastOf } from '../src/services/open-meteo/utils/hourly-forecast-of';
import { marineConditionsOf } from '../src/services/open-meteo/utils/marine-conditions-of';
import { tidesOf } from '../src/services/open-meteo/utils/tides-of';
import type { RiverLevel, RiverReading } from '@tightlog/conditions/river';
import { riverLevelResult } from '../src/services/environment-agency/utils/river-level-result';

const FORECAST_UNITS = { temperature: '°C', wind: 'km/h', pressure: 'hPa' };

const NO_HOUR = {
  weather: null,
  temperature: null,
  rainChancePercent: null,
  cloudCoverPercent: null,
  pressure: null,
  wind: null,
  gusts: null,
  windFromDegrees: null,
};

describe('currentConditionsOf', () => {
  test('a current block with only a time', () => {
    expect(
      currentConditionsOf({ current: { time: '2026-11-02T02:00' } }),
    ).toEqual({
      available: true,
      units: { ...FORECAST_UNITS, rain: 'mm' },
      time: '2026-11-02T02:00',
      daylight: false,
      weather: null,
      temperature: null,
      feelsLike: null,
      rainLastHour: null,
      cloudCoverPercent: null,
      pressure: null,
      wind: null,
      gusts: null,
      windFromDegrees: null,
    });
  });

  test('a current block with no time', () => {
    expect(currentConditionsOf({ current: { temperature_2m: 11 } })).toEqual({
      available: false,
    });
  });

  test('no reply', () => {
    expect(currentConditionsOf(null)).toEqual({ available: false });
  });
});

describe('hourlyForecastOf', () => {
  const twoDays = Array.from({ length: 48 }, (_, hour) => hour);

  test('today with every field set for the first hour', () => {
    const result = hourlyForecastOf(
      {
        hourly: {
          time: twoDays.map(hour => `H${hour}`),
          weather_code: [61],
          temperature_2m: [9],
          precipitation_probability: [70],
          cloud_cover: [100],
          surface_pressure: [1004],
          wind_speed_10m: [20],
          wind_direction_10m: [210],
          wind_gusts_10m: [38],
        },
      },
      0,
    );

    expect(result).toEqual({
      available: true,
      timesAre: 'local time at the angler',
      units: FORECAST_UNITS,
      hours: twoDays.slice(0, 24).map(hour =>
        hour === 0
          ? {
              time: 'H0',
              weather: 'rain',
              temperature: 9,
              rainChancePercent: 70,
              cloudCoverPercent: 100,
              pressure: 1004,
              wind: 20,
              gusts: 38,
              windFromDegrees: 210,
            }
          : { ...NO_HOUR, time: `H${hour}` },
      ),
    });
  });

  test('a reply that ends part way through the day', () => {
    const result = hourlyForecastOf(
      { hourly: { time: ['H0', 'H1', 'H2'] } },
      0,
    );

    expect(result).toEqual({
      available: true,
      timesAre: 'local time at the angler',
      units: FORECAST_UNITS,
      hours: ['H0', 'H1', 'H2'].map(time => ({ ...NO_HOUR, time })),
    });
  });

  test('a day past the end of the reply', () => {
    expect(
      hourlyForecastOf(
        { hourly: { time: twoDays.map(hour => `H${hour}`) } },
        2,
      ),
    ).toEqual({ available: false });
  });

  test('no reply', () => {
    expect(hourlyForecastOf(null, 0)).toEqual({ available: false });
  });
});

describe('dailyForecastOf', () => {
  test('the past day and one day ahead with only dates', () => {
    expect(
      dailyForecastOf({ daily: { time: ['2026-11-01', '2026-11-02'] } }),
    ).toEqual({
      available: true,
      timesAre: 'local time at the angler',
      units: FORECAST_UNITS,
      days: [
        {
          date: '2026-11-02',
          weather: null,
          temperatureMin: null,
          temperatureMax: null,
          windMax: null,
          windFromDegrees: null,
          rainChancePercent: null,
          sunrise: null,
          sunset: null,
          pressure: { meanHpa: null, trend: null },
        },
      ],
    });
  });

  test('only the past day', () => {
    expect(dailyForecastOf({ daily: { time: ['2026-11-01'] } })).toEqual({
      available: false,
    });
  });

  test('no reply', () => {
    expect(dailyForecastOf(null)).toEqual({ available: false });
  });
});

describe('tidesOf', () => {
  test('a sea level with no heights', () => {
    expect(
      tidesOf({
        hourly: {
          time: ['2026-11-02T00:00', '2026-11-02T01:00'],
          sea_level_height_msl: [null, null],
        },
      }),
    ).toEqual({ available: false, reason: 'no sea nearby' });
  });

  test('no reply', () => {
    expect(tidesOf(null)).toEqual({
      available: false,
      reason: 'no sea nearby',
    });
  });
});

describe('marineConditionsOf', () => {
  test('a sea temperature only', () => {
    expect(
      marineConditionsOf({ current: { sea_surface_temperature: 13.1 } }),
    ).toEqual({
      available: true,
      units: { height: 'm', period: 's', temperature: '°C' },
      time: null,
      waveHeight: null,
      wavePeriod: null,
      waveFromDegrees: null,
      swellHeight: null,
      seaTemperature: 13.1,
      maxWaveHeightNext24h: null,
    });
  });

  test('neither a wave height nor a sea temperature', () => {
    expect(
      marineConditionsOf({
        current: { time: '2026-11-02T14:00', wave_period: 7 },
      }),
    ).toEqual({ available: false, reason: 'no sea nearby' });
  });

  test('no reply', () => {
    expect(marineConditionsOf(null)).toEqual({
      available: false,
      reason: 'no sea nearby',
    });
  });
});

const GAUGE = {
  id: 'ea:2001',
  label: 'Near Bridge',
  riverName: 'River Avon',
  town: null,
  latitude: 52.29,
  longitude: -1.53,
};

function levelOf(readings: RiverReading[]): RiverLevel {
  const latest = readings.at(-1) ?? { time: '2026-11-02T14:00:00Z', levelM: 1 };
  return { station: GAUGE, latest, trend: null, readings, flow: null };
}

describe('riverLevelResult', () => {
  test('two readings with the river falling', () => {
    expect(
      riverLevelResult(
        levelOf([
          { time: '2026-11-02T11:15:00Z', levelM: 1.3 },
          { time: '2026-11-02T14:00:00Z', levelM: 1.1 },
        ]),
      ),
    ).toEqual({
      available: true,
      station: 'Near Bridge',
      river: 'River Avon',
      levelM: 1.1,
      readAt: '2026-11-02T14:00:00Z',
      trend: 'falling',
      changeM: -0.2,
      since: '2026-11-02T11:15:00Z',
    });
  });

  test('one reading', () => {
    expect(
      riverLevelResult(
        levelOf([{ time: '2026-11-02T14:00:00Z', levelM: 1.42 }]),
      ),
    ).toEqual({
      available: true,
      station: 'Near Bridge',
      river: 'River Avon',
      levelM: 1.42,
      readAt: '2026-11-02T14:00:00Z',
      trend: 'steady',
      changeM: 0,
      since: '2026-11-02T14:00:00Z',
    });
  });

  test('no readings', () => {
    expect(riverLevelResult(levelOf([]))).toEqual({
      available: false,
      reason: 'the gauge has no recent readings',
    });
  });

  test('no level', () => {
    expect(riverLevelResult(null)).toEqual({
      available: false,
      reason: 'the gauge has no recent readings',
    });
  });
});
