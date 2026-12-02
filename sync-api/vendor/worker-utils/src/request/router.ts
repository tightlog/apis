import type { WorkerErrorBody } from '../http/error-code';
import { json } from './json';

type ParamNames<Route extends string> = string extends Route
  ? string
  : Route extends `${string}:${infer Name}/${infer Rest}`
    ? Name | ParamNames<Rest>
    : Route extends `${string}:${infer Name}`
      ? Name
      : never;

export type RouteParams<Route extends string> = {
  readonly [Name in ParamNames<Route>]: string;
};

export interface RouteContext<E, Route extends string = string> {
  request: Request;
  env: E;
  ctx: ExecutionContext;
  url: URL;
  route: Route;
  params: RouteParams<Route>;
}

export type RouteHandler<E, Route extends string = string> = (
  route: RouteContext<E, Route>,
) => Response | Promise<Response>;

interface StoredHandler<E> {
  handle(route: RouteContext<E>): Response | Promise<Response>;
}

export type RouteEntry<E> = readonly [
  route: string,
  handler: StoredHandler<E>['handle'],
];

export type RouteTable<E> = readonly RouteEntry<E>[];

export type Dispatch<E> = (
  request: Request,
  env: E,
  ctx: ExecutionContext,
) => Promise<Response | null>;

export function endpoint<Route extends string, E>(
  route: Route,
  handler: RouteHandler<E, Route>,
): RouteEntry<E> {
  return [route, handler];
}

export type Gate<E, Granted> = (route: RouteContext<E>) => Promise<Granted>;

export function withGate<E, Granted, Route extends string>(
  gate: Gate<E, Granted>,
  handler: (
    route: RouteContext<E, Route>,
    granted: Granted,
  ) => Response | Promise<Response>,
): RouteHandler<E, Route> {
  return async route => handler(route, await gate(route));
}

interface PatternRoute<E> {
  route: string;
  method: string;
  pattern: RegExp;
  names: string[];
  handler: StoredHandler<E>['handle'];
}

function splitRoute(route: string): [method: string, path: string] {
  const space = route.indexOf(' ');
  if (space < 0 || !route.startsWith('/', space + 1)) {
    throw new Error(`route must be "METHOD /path": ${route}`);
  }

  return [route.slice(0, space), route.slice(space + 1)];
}

function escapeRegExp(text: string): string {
  return text.replaceAll(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function pathPattern(path: string): RegExp {
  const source = path
    .split('/')
    .map(segment =>
      segment.startsWith(':') ? '([^/]+)' : escapeRegExp(segment),
    )
    .join('/');
  return new RegExp(`^${source}$`);
}

function paramNames(path: string): string[] {
  return path
    .split('/')
    .filter(segment => segment.startsWith(':'))
    .map(segment => segment.slice(1));
}

function decodedParams(
  names: readonly string[],
  match: RegExpExecArray,
): Record<string, string> | null {
  const params: Record<string, string> = {};
  try {
    for (const [index, name] of names.entries()) {
      params[name] = decodeURIComponent(match[index + 1] ?? '');
    }
  } catch (error) {
    if (error instanceof URIError) {
      return null;
    }

    throw error;
  }

  return params;
}

export function router<E>(routes: RouteTable<E>): Dispatch<E> {
  const fixed = new Map<string, StoredHandler<E>['handle']>();
  const patterns: PatternRoute<E>[] = [];

  for (const [route, handler] of routes) {
    const [method, path] = splitRoute(route);
    const names = paramNames(path);
    if (names.length === 0) {
      if (fixed.has(route)) {
        throw new Error(`duplicate route: ${route}`);
      }

      fixed.set(route, handler);
      continue;
    }

    patterns.push({
      route,
      method,
      pattern: pathPattern(path),
      names,
      handler,
    });
  }

  return async (request, env, ctx) => {
    const url = new URL(request.url);
    const { pathname } = url;
    const { method } = request;
    const key = `${method} ${pathname}`;
    const base = { request, env, ctx, url };

    const exact = fixed.get(key);
    if (exact) {
      return exact({ ...base, route: key, params: {} });
    }

    for (const candidate of patterns) {
      if (candidate.method !== method) {
        continue;
      }

      const match = candidate.pattern.exec(pathname);
      if (!match) {
        continue;
      }

      const params = decodedParams(candidate.names, match);
      if (!params) {
        return json<WorkerErrorBody>({ error: 'invalid_path' }, 400);
      }

      return candidate.handler({ ...base, route: candidate.route, params });
    }

    return null;
  };
}

export function routeGroups<E>(
  ...groups: readonly RouteTable<E>[]
): RouteTable<E> {
  return groups.flat();
}

export function routeKeys<E>(routes: RouteTable<E>): string[] {
  return routes.map(([route]) => route).sort();
}
