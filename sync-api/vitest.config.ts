import { workerVitestConfig } from '@tightlog/worker-utils/vitest';

export default workerVitestConfig({ esbuild: { tsconfigRaw: '{}' } });
