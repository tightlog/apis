import type { z } from 'zod';
import type {
  openMeteoCurrentSchema,
  openMeteoForecastSchema,
  openMeteoHourlySchema,
  openMeteoMarineNowSchema,
  openMeteoMarineSchema,
} from '../../validation/open-meteo';

export type CurrentBody = z.output<typeof openMeteoCurrentSchema>;

export type HourlyBody = z.output<typeof openMeteoHourlySchema>;

export type ForecastBody = z.output<typeof openMeteoForecastSchema>;

export type MarineBody = z.output<typeof openMeteoMarineSchema>;

export type MarineNowBody = z.output<typeof openMeteoMarineNowSchema>;
