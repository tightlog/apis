import { DAY_MS } from '@tightlog/common/day-key';

export const MAX_IP_DAILY_UPLOAD_BYTES = 4 * 1024 * 1024 * 1024;
export const UNREFERENCED_MEDIA_TTL_MS = 7 * DAY_MS;

export function mediaKey(userId: string, basename: string): string {
  return `${userId}/${basename}`;
}
