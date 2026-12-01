import { secretMatches } from '../../utils/secret';
import type { OpenApiDocument } from './openapi';

export interface DocsEnv {
  DOCS_BASIC_AUTH?: string;
}

const SCALAR_SRC =
  'https://cdn.jsdelivr.net/npm/@scalar/api-reference@1.82.1/dist/browser/standalone.js';
const SCALAR_INTEGRITY =
  'sha384-3llXraiLKrfG/eL4517CCzYH4wdaQ+bXhZeTcZKnEyJUu2vwIdsFBOVMa3m5lD4h';

const PRIVATE_HEADERS = {
  'cache-control': 'no-store',
  'x-robots-tag': 'noindex',
};

function basicCredentials(header: string | null): string | null {
  if (!header?.startsWith('Basic ')) {
    return null;
  }

  try {
    return atob(header.slice('Basic '.length).trim());
  } catch {
    return null;
  }
}

function docsPage(title: string): string {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="robots" content="noindex" />
    <title>${title}</title>
  </head>
  <body>
    <div id="app"></div>
    <script src="${SCALAR_SRC}" integrity="${SCALAR_INTEGRITY}" crossorigin="anonymous"></script>
    <script>Scalar.createApiReference('#app', { url: '/openapi.json' });</script>
  </body>
</html>`;
}

export async function handleDocs(
  request: Request,
  env: DocsEnv,
  document: () => OpenApiDocument,
): Promise<Response | null> {
  const { pathname } = new URL(request.url);

  if (
    request.method !== 'GET' ||
    (pathname !== '/openapi.json' && pathname !== '/docs')
  ) {
    return null;
  }

  if (!env.DOCS_BASIC_AUTH) {
    return Response.json(
      {
        error: 'not_found',
      },
      { status: 404 },
    );
  }

  const presented = basicCredentials(request.headers.get('authorization'));

  if (!(await secretMatches(presented, env.DOCS_BASIC_AUTH))) {
    return new Response('Unauthorized', {
      status: 401,
      headers: {
        ...PRIVATE_HEADERS,
        'www-authenticate': 'Basic realm="Tightlog API docs", charset="UTF-8"',
      },
    });
  }

  const spec = document();

  if (pathname === '/openapi.json') {
    return Response.json(spec, {
      headers: PRIVATE_HEADERS,
    });
  }

  return new Response(docsPage(spec.info.title), {
    headers: {
      ...PRIVATE_HEADERS,
      'content-type': 'text/html; charset=utf-8',
    },
  });
}
