export const WMO_GROUP_NAMES = [
  'clear',
  'mainly clear',
  'partly cloudy',
  'overcast',
  'fog',
  'drizzle',
  'rain',
  'snow',
  'rain showers',
  'snow showers',
  'thunderstorm',
] as const;

export type WmoGroup = (typeof WMO_GROUP_NAMES)[number];

// https://open-meteo.com/en/docs - WMO weather interpretation codes
const WMO_GROUPS: readonly [maxCode: number, group: WmoGroup][] = [
  [0, 'clear'],
  [1, 'mainly clear'],
  [2, 'partly cloudy'],
  [3, 'overcast'],
  [48, 'fog'],
  [57, 'drizzle'],
  [67, 'rain'],
  [77, 'snow'],
  [82, 'rain showers'],
  [86, 'snow showers'],
  [99, 'thunderstorm'],
];

export function wmoGroup(code: number | null | undefined): WmoGroup | null {
  if (code == null || code < 0) {
    return null;
  }

  return WMO_GROUPS.find(([maxCode]) => code <= maxCode)?.[1] ?? null;
}
