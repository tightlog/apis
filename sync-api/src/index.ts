import { withWorkerSentry } from '@tightlog/worker-utils/worker/define';
import { handler } from './handler';
import type { Env } from './types';

export default withWorkerSentry<Env, typeof handler>(handler, {
  deniedHeaders: [],
});
