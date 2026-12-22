import { riverTrends } from '@tightlog/conditions/river';
import { WMO_GROUP_NAMES } from '@tightlog/conditions/wmo';
import { z } from 'zod';

export const LOCAL_TIMES = 'local time at the angler';

export const FORECAST_UNITS = {
  temperature: '°C',
  wind: 'km/h',
  pressure: 'hPa',
} as const;

export const CURRENT_CONDITIONS_UNITS = {
  ...FORECAST_UNITS,
  rain: 'mm',
} as const;

export const MARINE_UNITS = {
  height: 'm',
  period: 's',
  temperature: FORECAST_UNITS.temperature,
} as const;

const trendSchema = z.enum(riverTrends);

const reading = z.number().nullable();

const weatherSchema = z.enum(WMO_GROUP_NAMES).nullable();

const toolUnavailableSchema = z.object({
  available: z.literal(false),
  reason: z.string().optional(),
});

const forecastUnitsSchema = z.object({
  temperature: z.literal(FORECAST_UNITS.temperature),
  wind: z.literal(FORECAST_UNITS.wind),
  pressure: z.literal(FORECAST_UNITS.pressure),
});

const marineUnitsSchema = z.object({
  height: z.literal(MARINE_UNITS.height),
  period: z.literal(MARINE_UNITS.period),
  temperature: z.literal(MARINE_UNITS.temperature),
});

export const hourlyForecastResult = z.discriminatedUnion('available', [
  toolUnavailableSchema,
  z.object({
    available: z.literal(true),
    timesAre: z.literal(LOCAL_TIMES),
    units: forecastUnitsSchema,
    hours: z.array(
      z.object({
        time: z.string(),
        weather: weatherSchema,
        temperature: reading,
        rainChancePercent: reading,
        cloudCoverPercent: reading,
        pressure: reading,
        wind: reading,
        gusts: reading,
        windFromDegrees: reading,
      }),
    ),
  }),
]);

export const dailyForecastResult = z.discriminatedUnion('available', [
  toolUnavailableSchema,
  z.object({
    available: z.literal(true),
    timesAre: z.literal(LOCAL_TIMES),
    units: forecastUnitsSchema,
    days: z.array(
      z.object({
        date: z.string(),
        weather: weatherSchema,
        temperatureMin: reading,
        temperatureMax: reading,
        windMax: reading,
        windFromDegrees: reading,
        rainChancePercent: reading,
        sunrise: z.string().nullable(),
        sunset: z.string().nullable(),
        pressure: z
          .object({ meanHpa: reading, trend: trendSchema.nullable() })
          .nullable(),
      }),
    ),
  }),
]);

export const tidesResult = z.discriminatedUnion('available', [
  toolUnavailableSchema,
  z.object({
    available: z.literal(true),
    timesAre: z.literal(LOCAL_TIMES),
    turns: z.array(
      z.object({
        time: z.string(),
        kind: z.enum(['high', 'low']),
        heightM: z.number(),
      }),
    ),
  }),
]);

export const marineConditionsResult = z.discriminatedUnion('available', [
  toolUnavailableSchema,
  z.object({
    available: z.literal(true),
    units: marineUnitsSchema,
    time: z.string().nullable(),
    waveHeight: reading,
    wavePeriod: reading,
    waveFromDegrees: reading,
    swellHeight: reading,
    seaTemperature: reading,
    maxWaveHeightNext24h: reading,
  }),
]);

export const riverLevelResult = z.discriminatedUnion('available', [
  toolUnavailableSchema,
  z.object({
    available: z.literal(true),
    station: z.string(),
    river: z.string().nullable(),
    levelM: z.number(),
    readAt: z.string(),
    trend: trendSchema,
    changeM: z.number(),
    since: z.string(),
  }),
]);

const biteWindowSchema = z.object({ start: z.string(), end: z.string() });

export const solunarResult = z.object({
  timesAre: z.literal(LOCAL_TIMES),
  today: z.object({
    date: z.string(),
    moonPhase: z.string(),
    illuminationPercent: z.number(),
    rating: z.string(),
    majorWindows: z.array(biteWindowSchema),
    minorWindows: z.array(biteWindowSchema),
  }),
  nextNewMoon: z.string(),
  nextFullMoon: z.string(),
  outlook: z
    .array(
      z.object({ date: z.string(), moonPhase: z.string(), rating: z.string() }),
    )
    .optional(),
});

const conditionsReading = z.number().nullable().catch(null);

export const currentConditionsResult = z.discriminatedUnion('available', [
  z.object({ available: z.literal(false) }),
  z.looseObject({
    available: z.literal(true),
    units: forecastUnitsSchema.extend({
      rain: z.literal(CURRENT_CONDITIONS_UNITS.rain),
    }),
    weather: z.enum(WMO_GROUP_NAMES).nullable().catch(null),
    temperature: conditionsReading,
    feelsLike: conditionsReading,
    wind: conditionsReading,
    gusts: conditionsReading,
    windFromDegrees: conditionsReading,
    pressure: conditionsReading,
    rainLastHour: conditionsReading,
  }),
]);

export type CurrentConditionsResult = z.input<typeof currentConditionsResult>;

export const toolTextResultSchema = z.object({
  content: z.array(
    z.looseObject({ type: z.string(), text: z.string().optional() }),
  ),
  isError: z.boolean().optional(),
});

export type ToolTextResult = z.infer<typeof toolTextResultSchema>;

export type HourlyForecastResult = z.input<typeof hourlyForecastResult>;

export type DailyForecastResult = z.input<typeof dailyForecastResult>;

export type TidesResult = z.input<typeof tidesResult>;

export type MarineConditionsResult = z.input<typeof marineConditionsResult>;

export type RiverLevelResult = z.input<typeof riverLevelResult>;

export type SolunarResult = z.input<typeof solunarResult>;
