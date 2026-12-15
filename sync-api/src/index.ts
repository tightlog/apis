import { serveWorker } from '@tightlog/worker-utils/worker';
import sync from './routes';

export default serveWorker(sync);
