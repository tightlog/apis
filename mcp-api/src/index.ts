import { withWorkerSentry } from '@tightlog/worker-utils/worker/define';
import type { WorkerBaseEnv } from '@tightlog/worker-utils/worker/fetch';
import { handler } from './handler';

export default withWorkerSentry<WorkerBaseEnv, typeof handler>(handler, {
  deniedHeaders: [],
});
