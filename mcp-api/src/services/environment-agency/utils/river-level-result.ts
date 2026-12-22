import { riverTrend } from '@tightlog/conditions/river';
import type { RiverLevel } from '@tightlog/conditions/river';
import { unavailable } from '../../../shared';
import type { RiverLevelResult } from '../../../validation/tool-results';

export function riverLevelResult(level: RiverLevel | null): RiverLevelResult {
  const oldest = level?.readings[0];
  const latest = level?.readings.at(-1);
  if (!level || !latest || !oldest) {
    return unavailable('the gauge has no recent readings');
  }

  const change = latest.levelM - oldest.levelM;

  return {
    available: true,
    station: level.station.label,
    river: level.station.riverName,
    levelM: latest.levelM,
    readAt: latest.time,
    trend: riverTrend(oldest.levelM, latest.levelM),
    changeM: Math.round(change * 100) / 100,
    since: oldest.time,
  };
}
