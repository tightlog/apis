export const FISHING_REGIONS = [
  'britishIsles',
  'europe',
  'nordic',
  'northAmerica',
  'oceania',
  'southernAfrica',
  'latinAmerica',
  'asia',
  'other',
] as const;

export type FishingRegion = (typeof FISHING_REGIONS)[number];
