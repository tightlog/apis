export type Trend = 'rising' | 'falling' | 'steady';

export function trendOf(change: number, steadyBelow: number): Trend {
  if (Math.abs(change) < steadyBelow) {
    return 'steady';
  }

  return change > 0 ? 'rising' : 'falling';
}
