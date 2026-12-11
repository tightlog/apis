import { trendOf } from './trend';
import type { Trend } from './trend';

export const RIVER_GAUGE_SEARCH_KM = 12;

export const RIVER_READING_COUNT = 12;

export const RIVER_READING_STEP_MS = 15 * 60 * 1000;

export const RIVER_READING_WINDOW_MS =
  RIVER_READING_COUNT * RIVER_READING_STEP_MS;

const RIVER_STEADY_M = 0.01;

const EARTH_RADIUS_KM = 6371;

const EA_STATIONS_URL =
  'https://environment.data.gov.uk/flood-monitoring/id/stations';

export interface EaReading {
  dateTime?: string | undefined;
  value?: number | number[] | undefined;
}

export interface EaMeasure {
  '@id'?: string | undefined;
  parameter?: string | undefined;
  qualifier?: string | undefined;
  unitName?: string | undefined;
  latestReading?: EaReading | undefined;
}

export interface EaStation {
  '@id'?: string | undefined;
  label?: string | string[] | undefined;
  riverName?: string | undefined;
  town?: string | undefined;
  lat?: number | number[] | undefined;
  long?: number | number[] | undefined;
  stationReference?: string | undefined;
  measures?: EaMeasure | EaMeasure[] | undefined;
}

export interface EaItems<Item> {
  items?: Item | Item[];
}

export type RiverTrend = Trend;

export const riverTrends = {
  rising: 'rising',
  falling: 'falling',
  steady: 'steady',
} as const satisfies { [T in RiverTrend]: T };

export const riverProviders = ['ea', 'sepa', 'nrw'] as const;

export type RiverProvider = (typeof riverProviders)[number];

const RIVER_GAUGES_SHOWN = 3;

export interface RiverGauge {
  id: string;
  label: string;
  riverName: string | null;
  town: string | null;
  latitude: number;
  longitude: number;
}

export interface NearRiverGauge extends RiverGauge {
  distanceKm: number;
}

export interface RiverReading {
  time: string;
  levelM: number;
}

export interface RiverFlow {
  cumecs: number;
  time: string;
}

export interface RiverLevel {
  station: RiverGauge;
  latest: RiverReading;
  trend: RiverTrend | null;
  readings: RiverReading[];
  flow: RiverFlow | null;
}

interface RiverGaugeRef {
  provider: RiverProvider;
  ref: string;
}

const GAUGE_REF_PATTERN = /^[A-Za-z0-9_-]{1,40}$/;

function isRiverProvider(value: string): value is RiverProvider {
  return riverProviders.some(provider => provider === value);
}

export function riverGaugeId(provider: RiverProvider, ref: string): string {
  return `${provider}:${ref}`;
}

export function parseRiverGaugeId(id: string): RiverGaugeRef | null {
  const colon = id.indexOf(':');
  const provider = id.slice(0, colon);
  const ref = id.slice(colon + 1);
  return colon > 0 && isRiverProvider(provider) && GAUGE_REF_PATTERN.test(ref)
    ? { provider, ref }
    : null;
}

export function roundLevel(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function readingsTrend(readings: readonly RiverReading[]): RiverTrend | null {
  const first = readings[0];
  const last = readings.at(-1);
  if (readings.length < 2 || !first || !last) {
    return null;
  }

  return riverTrend(first.levelM, last.levelM);
}

function recentReadings(readings: RiverReading[]): RiverReading[] {
  return readings
    .slice()
    .sort((a, b) => a.time.localeCompare(b.time))
    .slice(-RIVER_READING_COUNT);
}

export function riverLevelOf(
  gauge: RiverGauge,
  readings: RiverReading[],
  flow: RiverFlow | null,
  fallback: RiverReading | null = null,
): RiverLevel | null {
  const recent = recentReadings(readings);
  const latest = recent.at(-1) ?? fallback;
  return latest
    ? {
        station: gauge,
        latest,
        trend: readingsTrend(recent),
        readings: recent,
        flow,
      }
    : null;
}

export type RiverAlertDirection = 'above' | 'below';

export function riverAlertDecision(
  previousM: number | null,
  currentM: number,
  aboveM: number | null,
  belowM: number | null,
): RiverAlertDirection | null {
  if (previousM == null) {
    return null;
  }

  if (aboveM != null && previousM <= aboveM && currentM > aboveM) {
    return 'above';
  }

  if (belowM != null && previousM >= belowM && currentM < belowM) {
    return 'below';
  }

  return null;
}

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

export interface Point {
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

export interface LevelMeasure extends EaMeasure {
  '@id': string;
}

function hasId(measure: EaMeasure): measure is LevelMeasure {
  return measure['@id'] != null;
}

export function levelMeasure(station: EaStation): LevelMeasure | null {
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

export function gaugeDistanceKm(from: Point, gauge: Point): number {
  return Math.round(haversineKm(from, gauge) * 10) / 10;
}

export function nearestGauges(
  gauges: readonly RiverGauge[],
  near: Point,
): NearRiverGauge[] {
  return gauges
    .map(gauge => ({ ...gauge, distanceKm: gaugeDistanceKm(near, gauge) }))
    .filter(gauge => gauge.distanceKm <= RIVER_GAUGE_SEARCH_KM)
    .sort((a, b) => a.distanceKm - b.distanceKm || a.id.localeCompare(b.id))
    .slice(0, RIVER_GAUGES_SHOWN);
}
