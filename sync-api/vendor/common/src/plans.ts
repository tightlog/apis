export const PLAN_LIMITS = {
  freeCatches: 50,
  freeSpots: 6,
  freeOutlookDays: 3,
  proOutlookDays: 14,
  freeGenerationsPerDay: 2,
  freeChatMessagesPerWeek: 5,
  proCloudChatMessagesPerWeek: 100,
} as const;

type PlanFeatureId =
  | 'logging'
  | 'conditions'
  | 'offline'
  | 'competitions'
  | 'sharing'
  | 'backup'
  | 'insights'
  | 'outlook'
  | 'coach'
  | 'unlimited';

export const PLAN_FEATURE_LABEL = {
  logging: 'Catch, spot and session logging',
  conditions: 'Weather, moon and pressure saved with every catch',
  offline: 'Works with no signal on the bank',
  competitions: 'Competitions with a live leaderboard',
  sharing: 'Share to the feed with the spot kept approximate',
  backup: 'Backup and restore with one recovery code',
  insights: 'The session report, bite patterns and what works at each spot',
  outlook: `The ${PLAN_LIMITS.proOutlookDays}-day outlook, tides and river history`,
  coach: 'The coach, debriefs and every catch unlocked',
  unlimited: 'Every catch open and unlimited spots',
} as const satisfies Record<PlanFeatureId, string>;

export const FREE_FEATURES = [
  'logging',
  'conditions',
  'offline',
  'competitions',
  'sharing',
  'backup',
] as const satisfies readonly PlanFeatureId[];

export const PRO_FEATURES = [
  'insights',
  'outlook',
  'coach',
  'unlimited',
] as const satisfies readonly PlanFeatureId[];

export const paywallFeatures = [
  'insights',
  'outlook',
  'coach',
] as const satisfies readonly (typeof PRO_FEATURES)[number][];

export function usageDayKey(at: Date): string {
  return at.toISOString().slice(0, 10).split('-').join('');
}
