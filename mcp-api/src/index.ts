import { withWorkerSentry } from '@tightlog/worker-utils/worker/define';
import { handler } from './handler';
import type { McpEnv } from './types';

export default withWorkerSentry<McpEnv, typeof handler>(handler, {
  deniedHeaders: [],
});
