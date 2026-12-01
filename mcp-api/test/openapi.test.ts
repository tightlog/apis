/// <reference types="vite/client" />
import {
  documentedPaths,
  routeTablePaths,
  routeTableSources,
} from '@tightlog/worker-utils/request/openapi/openapi';
import { expect, test } from 'vitest';
import { mcpRoutes } from '../src/openapi';

const sources = import.meta.glob<string>('../src/**/*.ts', {
  query: '?raw',
  import: 'default',
  eager: true,
});

test('the OpenAPI document lists every route the Worker matches', () => {
  expect(documentedPaths(mcpRoutes)).toEqual(
    routeTablePaths(routeTableSources(sources)),
  );
});
