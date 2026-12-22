import { router } from '@tightlog/worker-utils/router';
import { withWorkerSentry, workerFetch } from '@tightlog/worker-utils/worker';
import type { Env } from './env';
import { openapi } from './openapi';
import { routes } from './routes';

export default withWorkerSentry<Env>({
  fetch: workerFetch<Env>(router(routes), { name: 'mcp', openapi }),
});
