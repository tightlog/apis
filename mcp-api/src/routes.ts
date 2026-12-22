import { route } from '@tightlog/worker-utils/router';
import type { RouteTable } from '@tightlog/worker-utils/router';
import type { Env } from './env';
import { mcpRoutes } from './shared';
import { handleMcp } from './tools/handler';

export const routes: RouteTable<Env> = [
  route(mcpRoutes.call, handleMcp),
  route(mcpRoutes.stream, handleMcp),
  route(mcpRoutes.close, handleMcp),
];
