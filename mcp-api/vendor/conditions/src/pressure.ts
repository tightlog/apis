import { trendOf } from './trend';
import type { Trend } from './trend';

const PRESSURE_STEADY_HPA = 2;

export type PressureTrend = Trend;

export function pressureTrendOf(deltaHpa: number): PressureTrend {
  return trendOf(deltaHpa, PRESSURE_STEADY_HPA);
}

interface HourlySurfacePressure {
  time?: readonly (string | null)[];
  surface_pressure?: readonly (number | null)[];
}

function dailyMeanPressures(
  hourly: HourlySurfacePressure | undefined,
): Map<string, number> {
  const sums = new Map<string, { total: number; count: number }>();
  const times = hourly?.time ?? [];
  for (let i = 0; i < times.length; i++) {
    const pressure = hourly?.surface_pressure?.[i];
    const time = times[i];
    if (pressure == null || !Number.isFinite(pressure) || time == null) {
      continue;
    }

    const day = time.slice(0, 10);
    const bucket = sums.get(day) ?? { total: 0, count: 0 };
    bucket.total += pressure;
    bucket.count += 1;
    sums.set(day, bucket);
  }

  const means = new Map<string, number>();
  for (const [day, { total, count }] of sums) {
    means.set(day, Math.round(total / count));
  }

  return means;
}

function dayPressureTrend(
  previous: number | null,
  pressure: number | null,
): PressureTrend | null {
  if (previous == null || pressure == null) {
    return null;
  }

  return pressureTrendOf(pressure - previous);
}

export interface DayPressure {
  meanHpa: number | null;
  trend: PressureTrend | null;
}

export function dayPressures(
  dates: readonly (string | null | undefined)[],
  hourly: HourlySurfacePressure | undefined,
): DayPressure[] {
  const means = dailyMeanPressures(hourly);
  let previous: number | null = null;
  return dates.map(date => {
    const meanHpa = (date == null ? null : means.get(date)) ?? null;
    const trend = dayPressureTrend(previous, meanHpa);
    previous = meanHpa ?? previous;
    return { meanHpa, trend };
  });
}
