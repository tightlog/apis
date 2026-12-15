import { libsqlDb } from '@tightlog/worker-utils/sql';
import type { Db } from '@tightlog/worker-utils/sql';
import type { Env } from '../env';

export function syncDb(env: Env): Db {
  return libsqlDb(env);
}
