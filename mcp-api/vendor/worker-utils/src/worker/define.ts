import * as Sentry from '@sentry/cloudflare';
import type { OpenApiDocument } from '../request/openapi/openapi';
import type { RouteTable } from '../request/router';
import { router } from '../request/router';
import type { WorkerBaseEnv } from './fetch';
import { workerFetch } from './fetch';
import type { SentryEnv, WorkerSentryPolicy } from './sentry';
import { workerSentryOptions } from './sentry';

export interface WorkerDefinition<E, Q = unknown> {
  name: string;
  routes: RouteTable<E>;
  openapi?: () => OpenApiDocument;
  gate?: (request: Request, env: E) => Promise<Response | null>;
  respond?: (response: Response) => Response;
  scheduled?: ExportedHandlerScheduledHandler<E>;
  queue?: ExportedHandlerQueueHandler<E, Q>;
}

export interface WorkerHandler<E, Q = unknown> extends ExportedHandler<E, Q> {
  fetch: (request: Request, env: E, ctx: ExecutionContext) => Promise<Response>;
}

export function defineWorker<E extends WorkerBaseEnv, Q = unknown>({
  name,
  routes,
  openapi,
  gate,
  respond,
  scheduled,
  queue,
}: WorkerDefinition<E, Q>): WorkerHandler<E, Q> {
  const dispatch = router(routes);
  const fetch = workerFetch<E>(
    gate
      ? async (request, env, ctx) =>
          (await gate(request, env)) ?? dispatch(request, env, ctx)
      : dispatch,
    openapi ? { name, openapi } : { name },
  );
  const handler: WorkerHandler<E, Q> = {
    fetch: respond
      ? async (request, env, ctx) => respond(await fetch(request, env, ctx))
      : fetch,
  };
  if (scheduled) {
    handler.scheduled = scheduled;
  }

  if (queue) {
    handler.queue = queue;
  }

  return handler;
}

export function withWorkerSentry<
  E extends SentryEnv,
  H extends ExportedHandler<E, Q>,
  Q = unknown,
>(handler: H, policy: WorkerSentryPolicy): H {
  return Sentry.withSentry<E, Q, unknown, H>(
    workerSentryOptions<E>(policy),
    handler,
  );
}

interface DurableObjectClass {
  new (state: DurableObjectState, env: never): object;
}

export function instrumentDurableObjects<
  E extends SentryEnv,
  Classes extends Record<string, DurableObjectClass>,
>(policy: WorkerSentryPolicy, classes: Classes): Classes {
  const options = workerSentryOptions<E>(policy);
  const instrumented: Record<string, DurableObjectClass> = {};
  for (const [name, durableObject] of Object.entries(classes)) {
    // SAFETY: Sentry takes the Durable Object class and returns the same class shape.
    instrumented[name] = Sentry.instrumentDurableObjectWithSentry(
      options,
      durableObject as never,
    );
  }

  // SAFETY: each key of classes now holds its instrumented class.
  return instrumented as Classes;
}
