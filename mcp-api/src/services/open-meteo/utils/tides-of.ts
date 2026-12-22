import type { TidesResult } from '../../../validation/tool-results';
import { findTideExtremes, tidePointsOf } from '@tightlog/conditions/tides';
import { LOCAL_TIMES } from '../../../validation/tool-results';
import type { MarineBody } from '../../types/open-meteo';
import { unavailable } from '../../../shared';

export function tidesOf(body: MarineBody | null): TidesResult {
  const times = body?.hourly?.time ?? [];
  const heights = body?.hourly?.sea_level_height_msl ?? [];
  if (!heights.some(height => height != null)) {
    return unavailable('no sea nearby');
  }

  // Open-Meteo gives local times with no offset. Read them as UTC so the
  // turns keep the local wall clock whatever zone the runtime is in.
  const points = tidePointsOf(
    times.map(time => `${time}Z`),
    heights,
  );

  return {
    available: true,
    timesAre: LOCAL_TIMES,
    turns: findTideExtremes(points).map(({ time, kind, heightM }) => ({
      time: time.slice(0, 16),
      kind,
      heightM,
    })),
  };
}
