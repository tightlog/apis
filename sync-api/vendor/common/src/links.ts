export const INVITE_CODE_BODY = '[A-Z2-9]{8,12}';

const INVITE_CODE = new RegExp(`^${INVITE_CODE_BODY}$`);

const INVITE_PATH = /^\/c\/([^/]+)\/?$/;

const INVITE_LINK = new RegExp(
  `^https?://(?:www\\.)?tightlog\\.com/c/(${INVITE_CODE_BODY})/?$`,
  'i',
);

export function normaliseInviteCode(raw: string): string {
  return raw.trim().toUpperCase();
}

export function isInviteCode(value: string): boolean {
  return INVITE_CODE.test(value);
}

export function competitionInviteLink(code: string): string {
  return `https://tightlog.com/c/${normaliseInviteCode(code)}`;
}

export function competitionInviteCode(pathname: string): string | null {
  return INVITE_PATH.exec(pathname)?.[1] ?? null;
}

export function inviteCodeFromLink(raw: string): string | null {
  const code = raw.trim().match(INVITE_LINK)?.[1];
  return code ? normaliseInviteCode(code) : null;
}

export const APP_STORE_ID = '6790888529';

export const ANDROID_PACKAGE = 'com.example.tightlog';

export const APP_STORE_URL = `https://apps.apple.com/app/id${APP_STORE_ID}`;

export const GOOGLE_PLAY_URL = `https://play.google.com/store/apps/details?id=${ANDROID_PACKAGE}`;
