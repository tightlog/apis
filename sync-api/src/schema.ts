import { SCHEMA_VERSION_HEADER, SYNC_SCHEMA_VERSION } from './http';
import { syncError } from './errors';

export function requireSchemaVersion(request: Request): void {
  const raw = request.headers.get(SCHEMA_VERSION_HEADER);
  if (raw === null) {
    return;
  }

  const version = Number(raw);
  if (!Number.isInteger(version) || version < SYNC_SCHEMA_VERSION) {
    throw syncError('schema_outdated');
  }
}
