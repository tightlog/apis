import { serveWorker } from '@tightlog/worker-utils/worker';
import mcp from './routes';

export default serveWorker(mcp);
