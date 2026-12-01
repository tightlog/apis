import { z } from 'zod';

export type ApiMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

type HttpVerb = 'get' | 'post' | 'put' | 'patch' | 'delete';

export type JsonSchema = z.core.JSONSchema.JSONSchema;

type JsonSchemaValue = z.core.JSONSchema._JSONSchema;

export interface ApiRoute {
  method: ApiMethod;
  path: string;
  summary: string;
  auth: readonly string[];
  body?: z.ZodType;
  query?: z.ZodObject;
  bodyType?: string;
}

export interface SecurityScheme {
  type: 'http' | 'apiKey';
  scheme?: 'bearer' | 'basic';
  in?: 'header';
  name?: string;
  description: string;
}

export interface OpenApiInfo {
  title: string;
  version: string;
  description: string;
}

interface OpenApiParameter {
  name: string;
  in: 'path' | 'query';
  required: boolean;
  schema: JsonSchemaValue;
}

interface OpenApiMedia {
  schema: JsonSchema;
}

interface OpenApiRequestBody {
  required: true;
  content: Record<string, OpenApiMedia>;
}

interface OpenApiResponse {
  description: string;
  content?: Record<string, OpenApiMedia>;
}

interface OpenApiOperation {
  summary: string;
  security: Record<string, string[]>[];
  parameters?: OpenApiParameter[];
  requestBody?: OpenApiRequestBody;
  responses: Record<string, OpenApiResponse>;
}

export interface OpenApiDocument {
  openapi: '3.1.0';
  info: OpenApiInfo;
  servers: { url: string }[];
  paths: Record<string, Partial<Record<HttpVerb, OpenApiOperation>>>;
  components: {
    securitySchemes: Record<string, SecurityScheme>;
    schemas: Record<string, JsonSchema>;
  };
}

const ERROR_RESPONSE: OpenApiResponse = {
  description: 'Error. The body names the error code.',
  content: {
    'application/json': {
      schema: { $ref: '#/components/schemas/ErrorBody' },
    },
  },
};

const PATH_PARAM = /:([A-Za-z]+)/g;

export function openApiPath(path: string): string {
  return path.replace(PATH_PARAM, '{$1}');
}

export function jsonSchema(schema: z.ZodType): JsonSchema {
  return z.toJSONSchema(schema, {
    io: 'input',
    unrepresentable: 'any',
    target: 'draft-2020-12',
  });
}

function queryParameters(schema: z.ZodObject): OpenApiParameter[] {
  const query = jsonSchema(schema);
  return Object.entries(query.properties ?? {}).map(([name, property]) => ({
    name,
    in: 'query',
    required: query.required?.includes(name) ?? false,
    schema: property,
  }));
}

function requestBody(route: ApiRoute): OpenApiRequestBody | null {
  if (route.body) {
    return {
      required: true,
      content: { 'application/json': { schema: jsonSchema(route.body) } },
    };
  }

  if (route.bodyType) {
    return { required: true, content: { [route.bodyType]: { schema: {} } } };
  }

  return null;
}

function operation(route: ApiRoute): OpenApiOperation {
  const parameters: OpenApiParameter[] = [
    ...[...route.path.matchAll(PATH_PARAM)].map((match): OpenApiParameter => ({
      name: match[1] ?? '',
      in: 'path',
      required: true,
      schema: { type: 'string' },
    })),
    ...(route.query ? queryParameters(route.query) : []),
  ];

  const result: OpenApiOperation = {
    summary: route.summary,
    security:
      route.auth.length === 0
        ? []
        : [Object.fromEntries(route.auth.map(name => [name, []]))],

    responses: {
      '200': { description: 'Success.' },
      '400': ERROR_RESPONSE,
      '401': ERROR_RESPONSE,
      '403': ERROR_RESPONSE,
      '404': ERROR_RESPONSE,
      '429': ERROR_RESPONSE,
      '500': ERROR_RESPONSE,
    },
  };

  if (parameters.length > 0) {
    result.parameters = parameters;
  }

  const body = requestBody(route);
  if (body) {
    result.requestBody = body;
  }

  return result;
}

const VERBS = {
  GET: 'get',
  POST: 'post',
  PUT: 'put',
  PATCH: 'patch',
  DELETE: 'delete',
} satisfies Record<ApiMethod, HttpVerb>;

export function openApiDocument(
  info: OpenApiInfo,
  securitySchemes: Record<string, SecurityScheme>,
  routes: readonly ApiRoute[],
): OpenApiDocument {
  const paths: OpenApiDocument['paths'] = {};
  for (const route of routes) {
    const path = openApiPath(route.path);
    paths[path] = { ...paths[path], [VERBS[route.method]]: operation(route) };
  }

  return {
    openapi: '3.1.0',
    info,
    servers: [{ url: '/' }],
    paths,
    components: {
      securitySchemes,
      schemas: {
        ErrorBody: {
          type: 'object',
          required: ['error'],
          properties: { error: { type: 'string' } },
        },
      },
    },
  };
}

const ROUTE_LITERAL =
  /['`](?:(?:GET|POST|PUT|PATCH|DELETE) )?(\/(?:v1|api|attest|webhook|notifications|mcp)(?:\/[\w:-]+)*)['`]/g;

export function routeTablePaths(sources: readonly string[]): string[] {
  const paths = new Set<string>();
  for (const source of sources) {
    for (const match of source.matchAll(ROUTE_LITERAL)) {
      paths.add(openApiPath(match[1] ?? ''));
    }
  }

  return [...paths].sort();
}

export function documentedPaths(routes: readonly ApiRoute[]): string[] {
  return [...new Set(routes.map(route => openApiPath(route.path)))].sort();
}

export function routeTableSources(files: Record<string, string>): string[] {
  return Object.entries(files)
    .filter(
      ([name]) => !name.endsWith('/openapi.ts') && !name.includes('/services/'),
    )
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, source]) => source);
}
