import type { Value } from '@libsql/client/web';
import { z } from 'zod';
import {
  SYNC_TEXT_MAX,
  SYNC_ROW_FIELDS,
  SYNC_TABLE_NAMES,
  epochMs,
  isoInstant,
} from './http';
import type { SyncField, SyncTableName, SyncTableRow } from './http';
import type { SqlRow } from '@tightlog/worker-utils/services/libsql';
import type { SyncRow } from './types';

export const MAX_FUTURE_SKEW_MS = 60_000;

type DbValue = string | number | null;
type SyncValue = string | number | boolean | null;

interface Field {
  column: string;
  toDb: (value: unknown) => DbValue;
  fromDb: (value: Value) => SyncValue;
}

const syncValueSchema = z
  .union([z.string(), z.number(), z.boolean(), z.null()])
  .catch(null);

export const syncRowSchema = z.record(z.string(), syncValueSchema).catch({});

export type SyncRowInput = z.infer<typeof syncRowSchema>;

export interface SanitizedRow {
  id: string;
  updatedAtMs: number;
  deletedAt: string | null;
  values: DbValue[];
  sent: boolean[];
}

function clip(value: string, max = SYNC_TEXT_MAX): string {
  return value.slice(0, max);
}

function codec(field: SyncField): Omit<Field, 'column'> {
  switch (field.type) {
    case 'text': {
      const { max } = field;
      return {
        toDb: value => (typeof value === 'string' ? clip(value, max) : ''),
        fromDb: value => (typeof value === 'string' ? value : ''),
      };
    }
    case 'textOrNull': {
      return {
        toDb: value => (typeof value === 'string' ? clip(value) : null),
        fromDb: value => (typeof value === 'string' ? value : null),
      };
    }
    case 'number': {
      return {
        toDb: value => (typeof value === 'number' ? value : null),
        fromDb: value => (typeof value === 'number' ? value : null),
      };
    }
    case 'boolean': {
      const fallback = field.fallback ? 1 : 0;
      return {
        toDb: value =>
          typeof value === 'boolean' ? (value ? 1 : 0) : fallback,
        fromDb: value => value === 1,
      };
    }
    case 'integer': {
      return {
        toDb: value =>
          typeof value === 'number' && Number.isFinite(value)
            ? Math.min(Math.max(Math.trunc(value), field.min), field.max)
            : field.fallback,
        fromDb: value => (typeof value === 'number' ? value : field.fallback),
      };
    }
    case 'oneOf': {
      return {
        toDb: value =>
          typeof value === 'string' && field.values.includes(value)
            ? value
            : field.fallback,
        fromDb: value =>
          typeof value === 'string' && field.values.includes(value)
            ? value
            : field.fallback,
      };
    }
    default: {
      return field satisfies never;
    }
  }
}

const RENAMED_COLUMNS = {
  spots: {},
  sessions: {},
  catches: { rigId: 'rig_uuid' },
  catch_media: {},
  session_events: {},
  pegs: {},
  rigs: {},
  rig_media: {},
  session_plans: {},
} satisfies {
  [T in SyncTableName]: Partial<
    Record<keyof (typeof SYNC_ROW_FIELDS)[T], string>
  >;
};

function snakeCase(name: string): string {
  return name.replaceAll(/[A-Z]/g, letter => `_${letter.toLowerCase()}`);
}

function buildFields(
  table: SyncTableName,
): readonly (readonly [string, Field])[] {
  const renamed: Record<string, string | undefined> = RENAMED_COLUMNS[table];
  const spec: Record<string, SyncField> = SYNC_ROW_FIELDS[table];
  return Object.entries(spec).map(([name, field]) => [
    name,
    { column: renamed[name] ?? snakeCase(name), ...codec(field) },
  ]);
}

// SAFETY: the entries are built from SYNC_TABLE_NAMES.
const TABLE_FIELDS = Object.fromEntries(
  SYNC_TABLE_NAMES.map(table => [table, buildFields(table)]),
) as Record<SyncTableName, readonly (readonly [string, Field])[]>;

function fields(table: SyncTableName): readonly (readonly [string, Field])[] {
  return TABLE_FIELDS[table];
}

export function dataColumns(table: SyncTableName): string[] {
  return fields(table).map(([, field]) => field.column);
}

export function neverCleared(table: SyncTableName, column: string): boolean {
  return table === 'sessions' && column === 'ended_at';
}

export const mediaTables = [
  'catch_media',
  'rig_media',
] as const satisfies readonly SyncTableName[];

export type MediaTableName = (typeof mediaTables)[number];

export function isMediaTable(table: SyncTableName): table is MediaTableName {
  return mediaTables.some(name => name === table);
}

function basenameIndex(table: MediaTableName): number {
  return fields(table).findIndex(([name]) => name === 'basename');
}

// SAFETY: the entries are built from mediaTables.
const MEDIA_BASENAME_INDEX = Object.fromEntries(
  mediaTables.map(table => [table, basenameIndex(table)]),
) as Record<MediaTableName, number>;

export function sanitizeRow(
  table: SyncTableName,
  row: SyncRowInput,
  nowMs?: number,
): SanitizedRow | null {
  const idValue = row['id'];
  const id = typeof idValue === 'string' ? idValue.slice(0, 128) : '';

  const updatedAtValue = row['updatedAt'];
  let updatedAtMs =
    typeof updatedAtValue === 'number' && Number.isFinite(updatedAtValue)
      ? Math.trunc(updatedAtValue)
      : null;

  if (!id || updatedAtMs === null || updatedAtMs <= 0) {
    return null;
  }

  if (nowMs !== undefined && Number.isFinite(nowMs)) {
    const ceiling = Math.trunc(nowMs) + MAX_FUTURE_SKEW_MS;
    if (updatedAtMs > ceiling) {
      updatedAtMs = ceiling;
    }
  }

  const deletedAtValue = row['deletedAt'];
  return {
    id,
    updatedAtMs,
    deletedAt: typeof deletedAtValue === 'string' ? clip(deletedAtValue) : null,
    values: fields(table).map(([name, field]) => field.toDb(row[name])),
    sent: fields(table).map(([name]) => Object.hasOwn(row, name)),
  };
}

export function syncRowFromDb<T extends SyncTableName>(
  table: T,
  dbRow: SqlRow,
): SyncTableRow<T>;
export function syncRowFromDb(table: SyncTableName, dbRow: SqlRow): SyncRow {
  const idValue = dbRow['id'];
  const updatedAtMs = dbRow['updated_at_ms'];
  const deletedAt = dbRow['deleted_at'];
  const syncRow: SyncRow = {
    id: typeof idValue === 'string' ? idValue : '',
    updatedAt: epochMs(typeof updatedAtMs === 'number' ? updatedAtMs : 0),
    deletedAt: typeof deletedAt === 'string' ? isoInstant(deletedAt) : null,
  };

  for (const [name, field] of fields(table)) {
    const columnValue = dbRow[field.column];
    syncRow[name] = field.fromDb(columnValue ?? null);
  }

  return syncRow;
}

export function mediaBasenameOf(
  table: MediaTableName,
  row: SanitizedRow,
): string | null {
  const value = row.values[MEDIA_BASENAME_INDEX[table]];
  return typeof value === 'string' && value ? value : null;
}
