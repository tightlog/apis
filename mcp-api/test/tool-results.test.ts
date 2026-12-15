import { describe, expect, test } from 'vitest';

import {
  currentConditionsOf,
  dailyForecastOf,
  hourlyForecastOf,
  marineConditionsOf,
  tidesOf,
  eaRiverLevelOf,
} from '../src/tools/tool-results';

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
  test('a current block with every field set', () => {
    expect(
      currentConditionsOf({
        current: {
          time: '2026-11-02T14:00',
          is_day: 1,
          temperature_2m: 11.2,
          apparent_temperature: 9.8,
          precipitation: 0.2,
          weather_code: 3,
          cloud_cover: 80,
          surface_pressure: 1008.4,
          wind_speed_10m: 14,
          wind_direction_10m: 240,
          wind_gusts_10m: 31,
        },
      }),
    ).toEqual({
      available: true,
      units: { ...FORECAST_UNITS, rain: 'mm' },
      time: '2026-11-02T14:00',
      daylight: true,
      weather: 'overcast',
      temperature: 11.2,
      feelsLike: 9.8,
      rainLastHour: 0.2,
      cloudCoverPercent: 80,
      pressure: 1008.4,
      wind: 14,
      gusts: 31,
      windFromDegrees: 240,
    });
  });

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

  test('tomorrow', () => {
    const result = hourlyForecastOf(
      {
        hourly: {
          time: twoDays.map(hour => `H${hour}`),
          wind_speed_10m: twoDays,
        },
      },
      1,
    );

    expect(result).toEqual({
      available: true,
      timesAre: 'local time at the angler',
      units: FORECAST_UNITS,
      hours: twoDays.slice(24).map(hour => ({
        ...NO_HOUR,
        time: `H${hour}`,
        wind: hour,
      })),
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
  test('the past day and one day ahead with every field set', () => {
    expect(
      dailyForecastOf({
        daily: {
          time: ['2026-11-01', '2026-11-02'],
          weather_code: [3, 61],
          temperature_2m_max: [13, 12.4],
          temperature_2m_min: [7, 6.1],
          wind_speed_10m_max: [10, 18],
          wind_direction_10m_dominant: [200, 225],
          precipitation_probability_max: [10, 70],
          sunrise: ['2026-11-01T06:59', '2026-11-02T07:01'],
          sunset: ['2026-11-01T16:34', '2026-11-02T16:32'],
        },
        hourly: {
          time: [
            '2026-11-01T00:00',
            '2026-11-01T12:00',
            '2026-11-02T00:00',
            '2026-11-02T12:00',
            '2026-11-02T23:00',
          ],
          surface_pressure: [1014, 1012, 1012, 1009, 1006],
        },
      }),
    ).toEqual({
      available: true,
      timesAre: 'local time at the angler',
      units: FORECAST_UNITS,
      days: [
        {
          date: '2026-11-02',
          weather: 'rain',
          temperatureMin: 6.1,
          temperatureMax: 12.4,
          windMax: 18,
          windFromDegrees: 225,
          rainChancePercent: 70,
          sunrise: '2026-11-02T07:01',
          sunset: '2026-11-02T16:32',
          pressure: { meanHpa: 1009, trend: 'falling' },
        },
      ],
    });
  });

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
  test('a high tide between two hours', () => {
    expect(
      tidesOf({
        hourly: {
          time: [
            '2026-11-02T00:00',
            '2026-11-02T01:00',
            '2026-11-02T02:00',
            '2026-11-02T03:00',
            '2026-11-02T04:00',
          ],
          sea_level_height_msl: [0.2, 1.4, 1.4, -1.1, -1.1],
        },
      }),
    ).toEqual({
      available: true,
      timesAre: 'local time at the angler',
      turns: [{ time: '2026-11-02T01:30', kind: 'high', heightM: 1.71 }],
    });
  });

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
  test('a sea state with every field set', () => {
    expect(
      marineConditionsOf({
        current: {
          time: '2026-11-02T14:00',
          wave_height: 1.2,
          wave_period: 7,
          wave_direction: 250,
          swell_wave_height: 0.8,
          sea_surface_temperature: 13.1,
        },
        hourly: { wave_height: [1.2, 1.9, null, 1.4] },
      }),
    ).toEqual({
      available: true,
      units: { height: 'm', period: 's', temperature: '°C' },
      time: '2026-11-02T14:00',
      waveHeight: 1.2,
      wavePeriod: 7,
      waveFromDegrees: 250,
      swellHeight: 0.8,
      seaTemperature: 13.1,
      maxWaveHeightNext24h: 1.9,
    });
  });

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

describe('eaRiverLevelOf', () => {
  test('two readings with the river rising', () => {
    expect(
      eaRiverLevelOf({ label: 'Near Bridge', riverName: 'River Avon' }, [
        { dateTime: '2026-11-02T14:00:00Z', value: 1.42 },
        { dateTime: '2026-11-02T11:15:00Z', value: 1.3 },
      ]),
    ).toEqual({
      available: true,
      station: 'Near Bridge',
      river: 'River Avon',
      levelM: 1.42,
      readAt: '2026-11-02T14:00:00Z',
      trend: 'rising',
      changeM: 0.12,
      since: '2026-11-02T11:15:00Z',
    });
  });

  test('two readings with the river falling', () => {
    expect(
      eaRiverLevelOf({ label: 'Near Bridge', riverName: 'River Avon' }, [
        { dateTime: '2026-11-02T14:00:00Z', value: 1.1 },
        { dateTime: '2026-11-02T11:15:00Z', value: 1.3 },
      ]),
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

  test('one reading, with a label list and a value list', () => {
    expect(
      eaRiverLevelOf(
        {
          label: ['Near Bridge', 'Near Bridge Gauge'],
          riverName: 'River Avon',
        },
        [{ dateTime: '2026-11-02T14:00:00Z', value: [1.42] }],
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

  test('a station with no label or river name', () => {
    expect(
      eaRiverLevelOf({}, [{ dateTime: '2026-11-02T14:00:00Z', value: 0.8 }]),
    ).toEqual({
      available: true,
      station: null,
      river: null,
      levelM: 0.8,
      readAt: '2026-11-02T14:00:00Z',
      trend: 'steady',
      changeM: 0,
      since: '2026-11-02T14:00:00Z',
    });
  });

  test('readings with no time or no value are skipped', () => {
    expect(
      eaRiverLevelOf({ label: 'Near Bridge' }, [
        { value: 2 },
        { dateTime: '2026-11-02T13:00:00Z' },
        { dateTime: '2026-11-02T12:00:00Z', value: 0.8 },
      ]),
    ).toEqual({
      available: true,
      station: 'Near Bridge',
      river: null,
      levelM: 0.8,
      readAt: '2026-11-02T12:00:00Z',
      trend: 'steady',
      changeM: 0,
      since: '2026-11-02T12:00:00Z',
    });
  });

  test('no readings', () => {
    expect(eaRiverLevelOf({ label: 'Near Bridge' }, [])).toEqual({
      available: false,
      reason: 'the gauge has no recent readings',
    });
  });
});
