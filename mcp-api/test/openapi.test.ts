import { documentedRoutes } from '@tightlog/worker-utils/request/openapi/openapi';
import { routeKeys } from '@tightlog/worker-utils/request/router';
import { expect, test } from 'vitest';
import { routes } from '../src/handler';
import { mcpRoutes } from '../src/openapi';

test('the OpenAPI document lists every route the Worker matches', () => {
  expect(documentedRoutes(mcpRoutes)).toEqual(routeKeys(routes));
});
