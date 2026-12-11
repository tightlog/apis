import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import type { SqlRow } from '@tightlog/worker-utils/services/libsql';
import { isSyncTableName, SYNC_ROW_FIELDS } from '../src/http';
import {
  dataColumns,
  MAX_FUTURE_SKEW_MS,
  sanitizeRow,
  syncRowFromDb,
  syncRowSchema,
} from '../src/tables';
import type { SanitizedRow, SyncRowInput } from '../src/tables';

const tableNames = Object.keys(SYNC_ROW_FIELDS).filter(isSyncTableName);
const tableArb = fc.constantFrom(...tableNames);

const fieldNames = [
  ...new Set(tableNames.flatMap(table => Object.keys(SYNC_ROW_FIELDS[table]))),
];

const textArb = fc.oneof(
  fc.string(),
  fc.string({ unit: 'binary', maxLength: 40 }),
);

const jsonValueArb = fc.oneof(
  textArb,
  fc.double({ noNaN: true, noDefaultInfinity: true }),
  fc.integer(),
  fc.boolean(),
  fc.constant(null),
);

const goodStampArb = fc.integer({ min: 1, max: 2 ** 45 });

const nowArb = fc.option(fc.integer({ min: 1, max: 2 ** 45 }), {
  nil: undefined,
});

const extrasArb = fc.dictionary(
  fc.oneof(fc.constantFrom(...fieldNames), fc.string()),
  jsonValueArb,
);

function inputArb(
  updatedAt: fc.Arbitrary<SyncRowInput[string]>,
): fc.Arbitrary<SyncRowInput> {
  return fc
    .record({
      extras: extrasArb,
      id: fc.string({ minLength: 1, maxLength: 140 }),
      updatedAt,
      deletedAt: fc.option(textArb, { nil: null }),
    })
    .map(({ extras, ...core }) => ({ ...extras, ...core }));
}

function readback(table: (typeof tableNames)[number], row: SanitizedRow) {
  const columns = dataColumns(table);
  const dbRow: SqlRow = {
    id: row.id,
    updated_at_ms: row.updatedAtMs,
    deleted_at: row.deletedAt,
  };
  for (const [i, value] of row.values.entries()) {
    const column = columns[i];
    if (column !== undefined) {
      dbRow[column] = value;
    }
  }

  return syncRowSchema.parse(syncRowFromDb(table, dbRow));
}

function sanitized(
  table: (typeof tableNames)[number],
  row: SyncRowInput,
  nowMs?: number,
): SanitizedRow {
  const result = sanitizeRow(table, row, nowMs);
  if (!result) {
    throw new Error(`row ${row['id']} did not sanitize`);
  }

  return result;
}

describe('sanitizeRow properties', () => {
  test('returns null or a positive integer stamp no later than now plus the skew', () => {
    fc.assert(
      fc.property(
        tableArb,
        inputArb(fc.oneof(goodStampArb, fc.double(), jsonValueArb)),
        nowArb,
        (table, row, nowMs) => {
          const result = sanitizeRow(table, row, nowMs);
          if (result === null) {
            return;
          }

          expect(Number.isInteger(result.updatedAtMs)).toBe(true);

          expect(result.updatedAtMs).toBeGreaterThan(0);
          if (nowMs !== undefined) {
            expect(result.updatedAtMs).toBeLessThanOrEqual(
              nowMs + MAX_FUTURE_SKEW_MS,
            );
          }
        },
      ),
    );
  });

  test('clamps a stamp past the skew ceiling to exactly the ceiling', () => {
    fc.assert(
      fc.property(
        tableArb,
        inputArb(goodStampArb),
        goodStampArb,
        (table, row, nowMs) => {
          const stamp = Number(row['updatedAt']);
          const expected = Math.min(stamp, nowMs + MAX_FUTURE_SKEW_MS);
          expect(sanitized(table, row, nowMs).updatedAtMs).toBe(expected);
        },
      ),
    );
  });

  test('rejects a non-finite, zero or negative stamp', () => {
    const badStamp = fc.oneof(
      fc.constantFrom(Number.NaN, Infinity, -Infinity, 0, -0),
      fc.double({ max: 0 }),
      fc.integer({ max: 0 }),
    );
    fc.assert(
      fc.property(tableArb, inputArb(badStamp), nowArb, (table, row, now) => {
        expect(sanitizeRow(table, row, now)).toBeNull();
      }),
    );
  });

  test('rejects a stamp below one millisecond, which truncates to zero', () => {
    const fraction = fc.double({ min: 0, max: 1, maxExcluded: true });
    fc.assert(
      fc.property(tableArb, inputArb(fraction), (table, row) => {
        expect(sanitizeRow(table, row)).toBeNull();
      }),
    );
  });

  test('a sanitized row read back and sanitized again keeps its values and reaches a fixpoint', () => {
    fc.assert(
      fc.property(
        tableArb,
        inputArb(goodStampArb),
        nowArb,
        (table, row, nowMs) => {
          const first = sanitized(table, row, nowMs);
          const second = sanitized(table, readback(table, first), nowMs);
          expect(second.id).toBe(first.id);

          expect(second.updatedAtMs).toBe(first.updatedAtMs);

          expect(second.deletedAt).toBe(first.deletedAt);

          expect(second.values).toEqual(first.values);

          expect(second.sent.every(Boolean)).toBe(true);

          const third = sanitized(table, readback(table, second), nowMs);
          expect(third).toEqual(second);
        },
      ),
    );
  });

  test('sent mirrors Object.hasOwn of each field on the input', () => {
    fc.assert(
      fc.property(tableArb, inputArb(goodStampArb), (table, row) => {
        const expected = Object.keys(SYNC_ROW_FIELDS[table]).map(name =>
          Object.hasOwn(row, name),
        );
        expect(sanitized(table, row).sent).toEqual(expected);
      }),
    );
  });
});
