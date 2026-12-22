import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import type { RouteContext } from '@tightlog/worker-utils/router';
import { requireServiceCaller } from '../auth/service-caller';
import type { Env } from '../env';
import { createServer } from './server';

export async function handleMcp(context: RouteContext<Env>): Promise<Response> {
  await requireServiceCaller(context);
  const transport = new WebStandardStreamableHTTPServerTransport({
    enableJsonResponse: true,
  });
  await createServer().connect(transport);
  return transport.handleRequest(context.request);
}
