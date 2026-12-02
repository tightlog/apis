import { trendOf } from './trend';
import type { Trend } from './trend';

export const RIVER_GAUGE_SEARCH_KM = 12;

export const RIVER_READING_COUNT = 12;

const RIVER_STEADY_M = 0.01;

const EARTH_RADIUS_KM = 6371;

const EA_STATIONS_URL =
  'https://environment.data.gov.uk/flood-monitoring/id/stations';

export interface EaReading {
  dateTime?: string;
  value?: number | number[];
}

export interface EaMeasure {
  '@id'?: string;
  parameter?: string;
  qualifier?: string;
  unitName?: string;
  latestReading?: EaReading;
}

export interface EaStation {
  '@id'?: string;
  label?: string | string[];
  riverName?: string;
  town?: string;
  lat?: number | number[];
  long?: number | number[];
  stationReference?: string;
  measures?: EaMeasure | EaMeasure[];
}

export interface EaItems<Item> {
  items?: Item | Item[];
}

export type RiverTrend = Trend;

export function riverTrend(fromM: number, toM: number): RiverTrend {
  return trendOf(toM - fromM, RIVER_STEADY_M);
}

export function asArray<T>(value: T | T[] | undefined): T[] {
  if (value == null) {
    return [];
  }

  return Array.isArray(value) ? value : [value];
}

export function firstNumber(
  value: number | number[] | undefined,
): number | null {
  const n = Array.isArray(value) ? value[0] : value;
  return n != null && Number.isFinite(n) ? n : null;
}

export function firstString(
  value: string | string[] | undefined,
): string | null {
  const s = Array.isArray(value) ? value[0] : value;
  return s != null && s.length > 0 ? s : null;
}

interface Point {
  latitude: number;
  longitude: number;
}

export function eaStationsUrl({ latitude, longitude }: Point): string {
  return (
    `${EA_STATIONS_URL}?parameter=level` +
    `&lat=${latitude.toFixed(4)}&long=${longitude.toFixed(4)}` +
    `&dist=${RIVER_GAUGE_SEARCH_KM}`
  );
}

export function eaStationUrl(stationReference: string): string {
  return `${EA_STATIONS_URL}/${stationReference}`;
}

export function eaReadingsUrl(measureId: string): string {
  return `${measureId}/readings?_sorted&_limit=${RIVER_READING_COUNT}`;
}

function haversineKm(a: Point, b: Point): number {
  const toRad = (degrees: number) => (degrees * Math.PI) / 180;
  const dLat = toRad(b.latitude - a.latitude);
  const dLon = toRad(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.latitude)) *
      Math.cos(toRad(b.latitude)) *
      Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(h));
}

interface LevelMeasure extends EaMeasure {
  '@id': string;
}

function hasId(measure: EaMeasure): measure is LevelMeasure {
  return measure['@id'] != null;
}

function levelMeasure(station: EaStation): LevelMeasure | null {
  const measures = asArray(station.measures)
    .filter(hasId)
    .filter(measure => measure.parameter === 'level');
  return (
    measures.find(measure => measure.qualifier === 'Stage') ??
    measures.find(measure => measure.qualifier == null) ??
    measures[0] ??
    null
  );
}

interface LevelGauge extends Point {
  station: EaStation;
  measure: LevelMeasure;
  distanceKm: number;
}

export function nearestLevelGauge(
  stations: readonly EaStation[],
  near: Point,
): LevelGauge | null {
  let nearest: LevelGauge | null = null;
  for (const station of stations) {
    const latitude = firstNumber(station.lat);
    const longitude = firstNumber(station.long);
    const measure = levelMeasure(station);
    if (latitude == null || longitude == null || !measure) {
      continue;
    }

    const distanceKm = haversineKm(near, { latitude, longitude });
    if (
      distanceKm <= RIVER_GAUGE_SEARCH_KM &&
      (nearest === null || distanceKm < nearest.distanceKm)
    ) {
      nearest = { station, measure, latitude, longitude, distanceKm };
    }
  }

  return nearest;
}
