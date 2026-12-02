import * as Sentry from '@sentry/cloudflare';
import type { WorkerErrorBody } from '../http/error-code';
import type { HealthEnv } from '../request/health';
import { ResponseError } from '../request/error';
import { handleHealth, handleVersion } from '../request/health';
import { json } from '../request/json';
import type { DocsEnv } from '../request/openapi/docs';
import { handleDocs } from '../request/openapi/docs';
import type { OpenApiDocument } from '../request/openapi/openapi';
import { logError } from './log';
import type { SentryEnv } from './sentry';

export interface WorkerBaseEnv extends DocsEnv, HealthEnv, SentryEnv {}

type FetchHandler<E> = (
  request: Request,
  env: E,
  ctx: ExecutionContext,
) => Response | null | Promise<Response | null>;

interface WorkerFetchOptions {
  name: string;
  openapi?: () => OpenApiDocument;
}

export function workerFetch<E extends HealthEnv & DocsEnv>(
  dispatch: FetchHandler<E>,
  { name, openapi }: WorkerFetchOptions,
): (request: Request, env: E, ctx: ExecutionContext) => Promise<Response> {
  return async (request, env, ctx) => {
    const { pathname } = new URL(request.url);
    if (pathname === '/health') {
      return handleHealth(env);
    }

    if (pathname === '/version') {
      return handleVersion(env);
    }

    try {
      const docs = openapi ? await handleDocs(request, env, openapi) : null;
      if (docs) {
        return docs;
      }

      return (
        (await dispatch(request, env, ctx)) ??
        json<WorkerErrorBody>({ error: 'not_found' }, 404)
      );
    } catch (error) {
      if (error instanceof ResponseError) {
        if (error.status >= 500) {
          Sentry.captureException(error.cause ?? error);
        }

        return json<WorkerErrorBody<string>>(
          { error: error.code },
          error.status,
        );
      }

      logError(`unhandled ${name} error`, error);
      return json<WorkerErrorBody>({ error: 'internal_error' }, 500);
    }
  };
}

interface MonitorOptions {
  checkinMargin: number;
  maxRuntime: number;
}

export function scheduledWithMonitor<E>(
  slug: string,
  run: (
    controller: ScheduledController,
    env: E,
    ctx: ExecutionContext,
  ) => Promise<void>,
  { checkinMargin, maxRuntime }: MonitorOptions,
): (
  controller: ScheduledController,
  env: E,
  ctx: ExecutionContext,
) => Promise<void> {
  return async (controller, env, ctx) => {
    await Sentry.withMonitor(slug, () => run(controller, env, ctx), {
      schedule: { type: 'crontab', value: controller.cron },
      checkinMargin,
      maxRuntime,
    });
  };
}
