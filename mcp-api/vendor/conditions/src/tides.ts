export interface TidePoint {
  time: string;
  heightM: number;
}

export interface TideExtreme extends TidePoint {
  kind: 'high' | 'low';
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function tidePointsOf(
  times: readonly (string | null | undefined)[],
  heights: readonly (number | null | undefined)[],
): TidePoint[] {
  const points: TidePoint[] = [];
  for (let i = 0; i < times.length; i++) {
    const height = heights[i];
    const time = times[i];
    if (time != null && height != null && Number.isFinite(height)) {
      points.push({ time, heightM: round2(height) });
    }
  }

  return points;
}

export function findTideExtremes(points: readonly TidePoint[]): TideExtreme[] {
  const extremes: TideExtreme[] = [];
  for (let i = 1; i < points.length - 1; i++) {
    const prevPoint = points[i - 1];
    const currPoint = points[i];
    const nextPoint = points[i + 1];
    if (!prevPoint || !currPoint || !nextPoint) {
      continue;
    }

    const prev = prevPoint.heightM;
    const curr = currPoint.heightM;
    const next = nextPoint.heightM;
    const isHigh = curr >= prev && curr > next;
    const isLow = curr <= prev && curr < next;
    if (!isHigh && !isLow) {
      continue;
    }

    const curvature = prev - 2 * curr + next;
    let offset = 0;
    let heightM = curr;
    if (curvature !== 0) {
      offset = Math.max(-1, Math.min(1, (prev - next) / (2 * curvature)));
      heightM = curr - ((prev - next) * offset) / 4;
    }

    const stepMs =
      new Date(nextPoint.time).getTime() - new Date(currPoint.time).getTime();
    const time = new Date(
      new Date(currPoint.time).getTime() + offset * stepMs,
    ).toISOString();
    extremes.push({
      time,
      heightM: round2(heightM),
      kind: isHigh ? 'high' : 'low',
    });
  }

  return extremes;
}
