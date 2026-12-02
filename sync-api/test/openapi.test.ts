import { documentedRoutes } from '@tightlog/worker-utils/request/openapi/openapi';
import { routeKeys } from '@tightlog/worker-utils/request/router';
import { expect, test } from 'vitest';
import { routes } from '../src/handler';
import { syncRoutes } from '../src/openapi';

test('the OpenAPI document lists every route the Worker matches', () => {
  expect(documentedRoutes(syncRoutes)).toEqual(routeKeys(routes));
});
