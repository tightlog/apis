import * as Sentry from '@sentry/cloudflare';

export const workersLog = {
  info: console.log,
  warn: console.warn,
  error: console.error,
} satisfies Record<'info' | 'warn' | 'error', (...args: unknown[]) => void>;

function errorText(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

export function logError(message: string, cause?: unknown): void {
  const entry =
    cause === undefined ? { message } : { message, error: errorText(cause) };
  console.error(JSON.stringify(entry));
  Sentry.captureException(
    cause instanceof Error ? cause : new Error(message, { cause }),
  );
}
