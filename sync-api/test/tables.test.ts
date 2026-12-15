import { describe, expect, test } from 'vitest';
import type { SqlRow } from '@tightlog/worker-utils/sql';
import {
  BAIT_TEXT_MAX,
  METHOD_TEXT_MAX,
  SPECIES_NAME_MAX,
  SPOT_NAME_MAX,
} from '@tightlog/common/text-limits';
import type { SyncTableName, SyncTableRow } from '../src/http';
import {
  epochMs,
  MAX_RIG_MEDIA,
  SYNC_ROW_FIELDS,
  SYNC_TEXT_MAX,
} from '../src/http';

import type { SanitizedRow, SyncRowInput } from '../src/rows/tables';
import { syncRepositories } from './__fixtures__/syncRepositories.fixture';
import {
  dataColumns,
  MAX_FUTURE_SKEW_MS,
  sanitizeRow,
  syncRowFromDb,
  syncRowSchema,
} from '../src/rows/tables';
import { syncDb } from './__fixtures__/syncRequest.fixture';

const NOW_MS = 1_800_000_000_000;

type ColumnValues = Record<string, SanitizedRow['values'][number]>;

function byColumn(
  table: SyncTableName,
  row: SanitizedRow | null,
): ColumnValues {
  const columns = dataColumns(table);
  return Object.fromEntries(
    (row?.values ?? []).map((value, i) => [columns[i] ?? `#${i}`, value]),
  );
}

describe('sanitizeRow', () => {
  test('a null row', () => {
    expect(sanitizeRow('catches', syncRowSchema.parse(null), NOW_MS)).toEqual(
      null,
    );
  });

  test('a non-object row', () => {
    expect(sanitizeRow('catches', syncRowSchema.parse('nope'), NOW_MS)).toEqual(
      null,
    );
  });

  test('an empty object', () => {
    expect(sanitizeRow('catches', {}, NOW_MS)).toEqual(null);
  });

  test('a row with only an id', () => {
    expect(sanitizeRow('catches', { id: 'a' }, NOW_MS)).toEqual(null);
  });

  test('an empty id', () => {
    expect(sanitizeRow('catches', { id: '', updatedAt: 5 }, NOW_MS)).toEqual(
      null,
    );
  });

  test('an updatedAt of zero', () => {
    expect(sanitizeRow('catches', { id: 'a', updatedAt: 0 }, NOW_MS)).toEqual(
      null,
    );
  });

  test('an updatedAt of NaN', () => {
    expect(sanitizeRow('catches', { id: 'a', updatedAt: NaN }, NOW_MS)).toEqual(
      null,
    );
  });

  test('coerces a full catch row to DB column values', () => {
    const row = sanitizeRow(
      'catches',
      {
        id: 'uuid-1',
        updatedAt: 1750000000000,
        deletedAt: null,
        species: 'Carp',
        weightKg: 9.5,
        lengthCm: null,
        caughtAt: '2026-07-01T10:00:00.000Z',
        timeUnknown: true,
        spotId: 'spot-uuid',
        sessionId: null,
        method: 'feeder',
        weather: 'cloudy',
        airTempC: 18.2,
        windKph: 12,
        pressureHpa: 1013,
        latitude: 53.4084,
        longitude: -2.9916,
        released: true,
        landed: true,
        pinned: false,
        bait: 'boilie',
        hookBait: 'wafter',
        rigId: 'rig-uuid',
        notes: 'margin bite',
        createdAt: '2026-07-01T10:05:00.000Z',
      },
      NOW_MS,
    );
    expect({
      id: row?.id,
      updatedAtMs: row?.updatedAtMs,
      deletedAt: row?.deletedAt,
    }).toEqual({ id: 'uuid-1', updatedAtMs: 1750000000000, deletedAt: null });

    expect(byColumn('catches', row)).toEqual<ColumnValues>({
      species: 'Carp',
      weight_kg: 9.5,
      length_cm: null,
      caught_at: '2026-07-01T10:00:00.000Z',
      time_unknown: 1,
      spot_id: 'spot-uuid',
      session_id: null,
      method: 'feeder',
      weather: 'cloudy',
      air_temp_c: 18.2,
      wind_kph: 12,
      pressure_hpa: 1013,
      latitude: 53.4084,
      longitude: -2.9916,
      released: 1,
      landed: 1,
      pinned: 0,
      bait: 'boilie',
      hook_bait: 'wafter',
      peg_id: null,
      peg: '',
      swim: '',
      depth_m: null,
      distance_m: null,
      rig_uuid: 'rig-uuid',
      quantity: 1,
      river_level_m: null,
      river_trend: null,
      notes: 'margin bite',
      created_at: '2026-07-01T10:05:00.000Z',
    });
  });

  test('defends against wrongly-typed values', () => {
    const row = sanitizeRow(
      'catches',
      syncRowSchema.parse({
        id: 'uuid-2',
        updatedAt: 1750000000000.7,
        deletedAt: 42,
        species: 123,
        weightKg: 'heavy',
        released: 'yes',
        landed: undefined,
        pinned: 1,
      }),
      NOW_MS,
    );
    expect(row).not.toBeNull();

    expect(row!.updatedAtMs).toBe(1750000000000);

    expect(row!.deletedAt).toBeNull();
    const values = byColumn('catches', row);

    expect([
      values['species'],
      values['weight_kg'],
      values['released'],
      values['landed'],
      values['pinned'],
    ]).toEqual(['', null, 0, 1, 0]);
  });

  test('stores no depth or distance for a value that is not a number', () => {
    const row = sanitizeRow(
      'catches',
      syncRowSchema.parse({
        id: 'uuid-4',
        updatedAt: 1750000000000,
        depthM: 'deep',
        distanceM: '32',
      }),
      NOW_MS,
    );

    const values = byColumn('catches', row);
    expect({
      depth_m: values['depth_m'],
      distance_m: values['distance_m'],
    }).toEqual({ depth_m: null, distance_m: null });
  });

  test('keeps a deletedAt timestamp', () => {
    const row = sanitizeRow(
      'spots',
      {
        id: 'spot-1',
        updatedAt: 10,
        deletedAt: '2026-07-20T00:00:00.000Z',
        name: 'Willow Lake',
      },
      NOW_MS,
    );
    expect(row!.deletedAt).toBe('2026-07-20T00:00:00.000Z');
  });

  test('caps an oversized deletedAt like every other synced string', () => {
    const row = sanitizeRow(
      'spots',
      {
        id: 'spot-1',
        updatedAt: 10,
        deletedAt: 'x'.repeat(SYNC_TEXT_MAX + 1),
        notes: 'y'.repeat(SYNC_TEXT_MAX + 1),
      },
      NOW_MS,
    );
    expect(row!.deletedAt).toHaveLength(SYNC_TEXT_MAX);

    expect(byColumn('spots', row)['notes']).toHaveLength(SYNC_TEXT_MAX);
  });

  test('an over-long species name', () => {
    expect(
      byColumn(
        'catches',
        sanitizeRow(
          'catches',
          {
            id: 'catch-1',
            updatedAt: 10,
            species: 's'.repeat(SPECIES_NAME_MAX + 50),
          },
          NOW_MS,
        ),
      )['species'],
    ).toHaveLength(SPECIES_NAME_MAX);
  });

  test('an over-long bait', () => {
    expect(
      byColumn(
        'catches',
        sanitizeRow(
          'catches',
          {
            id: 'catch-1',
            updatedAt: 10,
            bait: 'b'.repeat(BAIT_TEXT_MAX + 50),
          },
          NOW_MS,
        ),
      )['bait'],
    ).toHaveLength(BAIT_TEXT_MAX);
  });

  test('an over-long hook bait', () => {
    expect(
      byColumn(
        'catches',
        sanitizeRow(
          'catches',
          {
            id: 'catch-1',
            updatedAt: 10,
            hookBait: 'h'.repeat(BAIT_TEXT_MAX + 50),
          },
          NOW_MS,
        ),
      )['hook_bait'],
    ).toHaveLength(BAIT_TEXT_MAX);
  });

  test('an over-long method', () => {
    expect(
      byColumn(
        'catches',
        sanitizeRow(
          'catches',
          {
            id: 'catch-1',
            updatedAt: 10,
            method: 'm'.repeat(METHOD_TEXT_MAX + 50),
          },
          NOW_MS,
        ),
      )['method'],
    ).toHaveLength(METHOD_TEXT_MAX);
  });

  test('an over-long spot name', () => {
    expect(
      byColumn(
        'spots',
        sanitizeRow(
          'spots',
          {
            id: 'spot-1',
            updatedAt: 10,
            name: 'n'.repeat(SPOT_NAME_MAX + 1),
          },
          NOW_MS,
        ),
      )['name'],
    ).toHaveLength(SPOT_NAME_MAX);
  });

  test('clamps a far-future updatedAt to the Worker clock (F1)', () => {
    const nowMs = 1_800_000_000_000;
    const tenYears = 10 * 365 * 24 * 60 * 60 * 1000;
    const row = sanitizeRow(
      'catches',
      { id: 'future', updatedAt: nowMs + tenYears },
      nowMs,
    );
    expect(row!.updatedAtMs).toBe(nowMs + MAX_FUTURE_SKEW_MS);
  });

  test('leaves an in-range updatedAt untouched when clamping (F1)', () => {
    const nowMs = 1_800_000_000_000;
    const row = sanitizeRow(
      'catches',
      { id: 'recent', updatedAt: nowMs - 5_000 },
      nowMs,
    );
    expect(row!.updatedAtMs).toBe(nowMs - 5_000);
  });
});

describe('syncRowFromDb', () => {
  test('maps a catches DB row back to a sync row', () => {
    const syncRow = syncRowFromDb('catches', {
      user_id: 'ignored',
      id: 'uuid-1',
      species: 'Carp',
      weight_kg: 9.5,
      length_cm: null,
      caught_at: '2026-07-01T10:00:00.000Z',
      time_unknown: 0,
      spot_id: 'spot-uuid',
      session_id: null,
      method: 'feeder',
      weather: 'cloudy',
      air_temp_c: 18.2,
      wind_kph: 12,
      pressure_hpa: 1013,
      latitude: 53.4084,
      longitude: -2.9916,
      released: 1,
      landed: 1,
      pinned: 0,
      bait: 'boilie',
      hook_bait: 'wafter',
      rig_uuid: 'rig-uuid',
      quantity: 4,
      river_level_m: 0.812,
      river_trend: 'rising',
      notes: 'margin bite',
      created_at: '2026-07-01T10:05:00.000Z',
      updated_at_ms: 1750000000000,
      deleted_at: null,
    });
    expect(syncRow).toEqual<SyncTableRow<'catches'>>({
      id: 'uuid-1',
      updatedAt: epochMs(1750000000000),
      species: 'Carp',
      weightKg: 9.5,
      lengthCm: null,
      caughtAt: '2026-07-01T10:00:00.000Z',
      timeUnknown: false,
      spotId: 'spot-uuid',
      sessionId: null,
      method: 'feeder',
      weather: 'cloudy',
      airTempC: 18.2,
      windKph: 12,
      pressureHpa: 1013,
      latitude: 53.4084,
      longitude: -2.9916,
      released: true,
      landed: true,
      pinned: false,
      bait: 'boilie',
      hookBait: 'wafter',
      pegId: null,
      peg: '',
      swim: '',
      depthM: null,
      distanceM: null,
      rigId: 'rig-uuid',
      quantity: 4,
      riverLevelM: 0.812,
      riverTrend: 'rising',
      notes: 'margin bite',
      createdAt: '2026-07-01T10:05:00.000Z',
      deletedAt: null,
    });
  });

  test('round-trips sanitize -> db row -> sync row', () => {
    const input = {
      id: 'sess-1',
      updatedAt: epochMs(1750000000001),
      deletedAt: null,
      name: 'Dawn on the weir pool',
      startedAt: '2026-07-01T06:00:00.000Z',
      endedAt: null,
      notes: 'dawn session',
      rodCount: null,
      setup: '',
      spotId: 'spot-uuid',
      pegId: 'peg-uuid',
      peg: '14',
      swim: 'Island',
      weather: 'overcast',
      airTempC: 9,
      windKph: 19,
      pressureHpa: 1003,
      competitionId: 'comp-1',
      section: 'B',
      matchTotalKg: 14.288,
      matchRank: 3,
      matchSectionRank: 1,
      matchFieldSize: 24,
      matchDnw: false,
      matchPoints: 3,
      riverLevelM: 1.204,
      riverTrend: 'falling',
      timeZone: 'Europe/London',
      createdAt: '2026-07-01T06:00:00.000Z',
    };

    const sanitized = sanitizeRow('sessions', input, NOW_MS)!;
    const columns = dataColumns('sessions');
    const dbRow: SqlRow = {};
    dbRow['id'] = sanitized.id;
    dbRow['updated_at_ms'] = sanitized.updatedAtMs;
    dbRow['deleted_at'] = sanitized.deletedAt;

    for (const [i, column] of columns.entries()) {
      dbRow[column] =
        sanitized.values[i] === undefined ? null : sanitized.values[i];
    }

    expect(syncRowFromDb('sessions', dbRow)).toEqual<SyncTableRow<'sessions'>>(
      input,
    );
  });
});

describe('catch quantity', () => {
  test('stores the net a newer build sends', () => {
    const row = sanitizeRow(
      'catches',
      {
        id: 'catch-net',
        updatedAt: 1750000000000,
        quantity: 12,
      },
      NOW_MS,
    );

    expect(byColumn('catches', row)['quantity']).toBe(12);
  });

  test('a quantity of zero', () => {
    const row = sanitizeRow(
      'catches',
      syncRowSchema.parse({
        id: 'catch-bad',
        updatedAt: 1750000000000,
        quantity: 0,
      }),
      NOW_MS,
    );

    expect(byColumn('catches', row)['quantity']).toBe(1);
  });

  test('a quantity of a negative number', () => {
    const row = sanitizeRow(
      'catches',
      syncRowSchema.parse({
        id: 'catch-bad',
        updatedAt: 1750000000000,
        quantity: -3,
      }),
      NOW_MS,
    );

    expect(byColumn('catches', row)['quantity']).toBe(1);
  });

  test('a quantity of text', () => {
    const row = sanitizeRow(
      'catches',
      syncRowSchema.parse({
        id: 'catch-bad',
        updatedAt: 1750000000000,
        quantity: 'twelve',
      }),
      NOW_MS,
    );

    expect(byColumn('catches', row)['quantity']).toBe(1);
  });

  test('a quantity of null', () => {
    const row = sanitizeRow(
      'catches',
      syncRowSchema.parse({
        id: 'catch-bad',
        updatedAt: 1750000000000,
        quantity: null,
      }),
      NOW_MS,
    );

    expect(byColumn('catches', row)['quantity']).toBe(1);
  });

  test('a quantity of a fraction', () => {
    const row = sanitizeRow(
      'catches',
      syncRowSchema.parse({
        id: 'catch-bad',
        updatedAt: 1750000000000,
        quantity: 2.7,
      }),
      NOW_MS,
    );

    expect(byColumn('catches', row)['quantity']).toBe(2);
  });

  test('a quantity of more than the cap', () => {
    const row = sanitizeRow(
      'catches',
      syncRowSchema.parse({
        id: 'catch-bad',
        updatedAt: 1750000000000,
        quantity: 5000,
      }),
      NOW_MS,
    );

    expect(byColumn('catches', row)['quantity']).toBe(999);
  });

  test('reads a stored row without a quantity as one fish', () => {
    expect(
      syncRowFromDb('catches', { id: 'c1', updated_at_ms: 1 }).quantity,
    ).toBe(1);
  });
});

describe('session rows', () => {
  test('stores a session from a build without the place fields as their empty defaults', () => {
    const row = sanitizeRow(
      'sessions',
      {
        id: 'sess-old',
        updatedAt: 1750000000000,
        name: null,
        startedAt: '2026-07-01T06:00:00.000Z',
        endedAt: null,
        notes: '',
        rodCount: null,
        setup: '',
        createdAt: '2026-07-01T06:00:00.000Z',
      },
      NOW_MS,
    );
    const values = byColumn('sessions', row);

    expect({
      spot_id: values['spot_id'],
      peg: values['peg'],
      swim: values['swim'],
      weather: values['weather'],
      air_temp_c: values['air_temp_c'],
      wind_kph: values['wind_kph'],
      pressure_hpa: values['pressure_hpa'],
    }).toEqual({
      spot_id: null,
      peg: '',
      swim: '',
      weather: '',
      air_temp_c: null,
      wind_kph: null,
      pressure_hpa: null,
    });
  });

  test('an air temperature that is text', () => {
    const row = sanitizeRow(
      'sessions',
      syncRowSchema.parse({
        id: 'sess-bad',
        updatedAt: 1750000000000,
        airTempC: 'warm',
      }),
      NOW_MS,
    );

    expect(byColumn('sessions', row)['air_temp_c']).toBeNull();
  });

  test('a pressure sent as text', () => {
    const row = sanitizeRow(
      'sessions',
      syncRowSchema.parse({
        id: 'sess-bad',
        updatedAt: 1750000000000,
        pressureHpa: '1003',
      }),
      NOW_MS,
    );

    expect(byColumn('sessions', row)['pressure_hpa']).toBeNull();
  });

  test('a spot id sent as a number', () => {
    const row = sanitizeRow(
      'sessions',
      syncRowSchema.parse({
        id: 'sess-bad',
        updatedAt: 1750000000000,
        spotId: 42,
      }),
      NOW_MS,
    );

    expect(byColumn('sessions', row)['spot_id']).toBeNull();
  });
});

describe('session match result', () => {
  test('stores a session from a build without the match fields as their empty defaults', () => {
    const row = sanitizeRow(
      'sessions',
      {
        id: 'sess-old',
        updatedAt: 1750000000000,
        startedAt: '2026-07-01T06:00:00.000Z',
        createdAt: '2026-07-01T06:00:00.000Z',
      },
      NOW_MS,
    );
    const values = byColumn('sessions', row);
    const matchColumns = [
      'competition_id',
      'section',
      'match_total_kg',
      'match_rank',
      'match_section_rank',
      'match_field_size',
      'match_dnw',
      'match_points',
    ];

    expect(matchColumns.map(column => values[column])).toEqual([
      null,
      '',
      null,
      null,
      null,
      null,
      0,
      null,
    ]);
  });

  test('a DNW reads back as a flag, not a weight', () => {
    const row = sanitizeRow(
      'sessions',
      {
        id: 'sess-dnw',
        updatedAt: 1750000000000,
        matchDnw: true,
        matchTotalKg: 'none',
        matchRank: 24,
      },
      NOW_MS,
    );
    const values = byColumn('sessions', row);

    expect({
      match_dnw: values['match_dnw'],
      match_total_kg: values['match_total_kg'],
      match_rank: values['match_rank'],
    }).toEqual({ match_dnw: 1, match_total_kg: null, match_rank: 24 });
  });
});

describe('the river gauge and level', () => {
  test('a spot from a build without the river fields', () => {
    const row = sanitizeRow(
      'spots',
      {
        id: 'spot-old',
        updatedAt: 1750000000000,
        name: 'Almond at Almondell',
      },
      NOW_MS,
    );
    const values = byColumn('spots', row);

    expect(
      ['gauge_id', 'gauge_name', 'alert_above_m', 'alert_below_m'].map(
        column => values[column],
      ),
    ).toEqual([null, null, null, null]);
  });

  test('a catch from a build without the river fields', () => {
    const row = sanitizeRow(
      'catches',
      {
        id: 'catch-old',
        updatedAt: 1750000000000,
        species: 'Brown trout',
      },
      NOW_MS,
    );
    const values = byColumn('catches', row);

    expect(
      ['river_level_m', 'river_trend'].map(column => values[column]),
    ).toEqual([null, null]);
  });

  test('a session from a build without the river fields', () => {
    const row = sanitizeRow(
      'sessions',
      {
        id: 'sess-old',
        updatedAt: 1750000000000,
        startedAt: '2026-07-01T06:00:00.000Z',
      },
      NOW_MS,
    );
    const values = byColumn('sessions', row);

    expect(
      ['river_level_m', 'river_trend'].map(column => values[column]),
    ).toEqual([null, null]);
  });

  test('a spot with a gauge and both alerts', () => {
    const row = sanitizeRow(
      'spots',
      {
        id: 'spot-1',
        updatedAt: 1750000000000,
        name: 'Aeron',
        gaugeId: 'nrw:4078',
        gaugeName: 'Aberaeron',
        alertAboveM: 1,
        alertBelowM: 0.4,
        riverLevelM: 2,
      },
      NOW_MS,
    );
    const values = byColumn('spots', row);

    expect({
      gauge_id: values['gauge_id'],
      gauge_name: values['gauge_name'],
      alert_above_m: values['alert_above_m'],
      alert_below_m: values['alert_below_m'],
      river_level_m: values['river_level_m'],
    }).toEqual({
      gauge_id: 'nrw:4078',
      gauge_name: 'Aberaeron',
      alert_above_m: 1,
      alert_below_m: 0.4,
      river_level_m: undefined,
    });
  });
});

describe('catch_media rows', () => {
  test('sanitizes a media row into its column values', () => {
    const row = sanitizeRow(
      'catch_media',
      {
        id: 'media-uuid',
        catchId: 'catch-uuid',
        basename: 'a'.repeat(64) + '.jpg',
        kind: 'photo',
        position: 2,
        createdAt: '2026-07-01T06:00:00.000Z',
        updatedAt: 1000,
        deletedAt: null,
      },
      NOW_MS,
    );

    expect(byColumn('catch_media', row)).toEqual<ColumnValues>({
      catch_id: 'catch-uuid',
      basename: 'a'.repeat(64) + '.jpg',
      kind: 'photo',
      position: 2,
      created_at: '2026-07-01T06:00:00.000Z',
    });
  });

  test('falls back to photo for an unknown kind', () => {
    const row = sanitizeRow(
      'catch_media',
      {
        id: 'media-uuid',
        kind: 'audio',
        updatedAt: 1000,
      },
      NOW_MS,
    );
    expect(byColumn('catch_media', row)['kind']).toBe('photo');
  });

  test('a position above the six-item range', () => {
    expect(
      byColumn(
        'catch_media',
        sanitizeRow(
          'catch_media',
          {
            id: 'a',
            position: 99,
            updatedAt: 1,
          },
          NOW_MS,
        ),
      )['position'],
    ).toEqual(5);
  });

  test('a negative position', () => {
    expect(
      byColumn(
        'catch_media',
        sanitizeRow(
          'catch_media',
          {
            id: 'b',
            position: -4,
            updatedAt: 1,
          },
          NOW_MS,
        ),
      )['position'],
    ).toEqual(0);
  });

  test('a position that is not a number', () => {
    expect(
      byColumn(
        'catch_media',
        sanitizeRow(
          'catch_media',
          {
            id: 'c',
            position: 'first',
            updatedAt: 1,
          },
          NOW_MS,
        ),
      )['position'],
    ).toEqual(0);
  });

  test('maps a stored row back to a sync row', () => {
    expect(
      syncRowFromDb('catch_media', {
        id: 'media-uuid',
        catch_id: 'catch-uuid',
        basename: 'a'.repeat(64) + '.jpg',
        kind: 'video',
        position: 1,
        created_at: '2026-07-01T06:00:00.000Z',
        updated_at_ms: 1000,
        deleted_at: null,
      }),
    ).toEqual<SyncTableRow<'catch_media'>>({
      id: 'media-uuid',
      catchId: 'catch-uuid',
      basename: 'a'.repeat(64) + '.jpg',
      kind: 'video',
      position: 1,
      createdAt: '2026-07-01T06:00:00.000Z',
      updatedAt: epochMs(1000),
      deletedAt: null,
    });
  });

  test('falls back to photo for an unknown stored kind', () => {
    expect(
      syncRowFromDb('catch_media', {
        id: 'media-uuid',
        catch_id: 'catch-uuid',
        basename: 'a'.repeat(64) + '.jpg',
        kind: 'audio',
        position: 0,
        created_at: '2026-07-01T06:00:00.000Z',
        updated_at_ms: 1000,
        deleted_at: null,
      }).kind,
    ).toBe('photo');
  });
});

const event = {
  id: 'event-uuid',
  updatedAt: 1750000000000,
  deletedAt: null,
  sessionId: 'session-uuid',
  kind: 'bite',
  at: '2026-12-06T09:14:00.000Z',
  line: 'Far line',
  note: '',
  converted: true,
  createdAt: '2026-12-06T09:14:01.000Z',
};

describe('session_events rows', () => {
  test('a line sent as a number', () => {
    const row = sanitizeRow(
      'session_events',
      syncRowSchema.parse({
        id: 'event-bad',
        updatedAt: 1750000000000,
        line: 13,
      }),
      NOW_MS,
    );

    expect(byColumn('session_events', row)['line']).toBe('');
  });

  test('a converted flag sent as text', () => {
    const row = sanitizeRow(
      'session_events',
      syncRowSchema.parse({
        id: 'event-bad',
        updatedAt: 1750000000000,
        converted: 'yes',
      }),
      NOW_MS,
    );

    expect(byColumn('session_events', row)['converted']).toBe(0);
  });

  test('an event with no kind', () => {
    const row = sanitizeRow(
      'session_events',
      {
        id: 'event-bare',
        updatedAt: 1750000000000,
      },
      NOW_MS,
    );

    expect(byColumn('session_events', row)['kind']).toBe('');
  });
});

const peg = {
  id: 'peg-uuid',
  updatedAt: 1750000000000,
  deletedAt: null,
  spotId: 'spot-uuid',
  name: 'Peg 14',
  section: 'B',
  notes: 'snags to the left',
  depthM: 2.4,
  distanceM: 13,
  createdAt: '2026-12-06T09:00:00.000Z',
};

const rig = {
  id: 'rig-uuid',
  updatedAt: 1750000000000,
  deletedAt: null,
  name: 'Method feeder',
  rod: '11ft feeder',
  reel: '4000',
  line: '8lb mono',
  hook: 'Barbless',
  bait: 'Wafter',
  notes: 'short hooklength on the island',
  hookSize: '16',
  hooklengthCm: 10,
  lineLb: 8,
  hooklengthLb: 6,
  feederG: 30,
  floatG: null,
  poleM: null,
  createdAt: '2026-12-06T09:00:00.000Z',
};

describe('rig_media rows', () => {
  test('keeps the rig photo position inside the rig photo limit', () => {
    const row = sanitizeRow(
      'rig_media',
      {
        id: 'rig-photo',
        updatedAt: 1750000000000,
        rigId: 'rig-uuid',
        basename: 'a.jpg',
        position: 40,
      },
      NOW_MS,
    );

    expect(byColumn('rig_media', row)['position']).toBe(MAX_RIG_MEDIA - 1);
  });
});

const rigPhoto = {
  id: 'rig-photo',
  updatedAt: 1750000000000,
  deletedAt: null,
  rigId: 'rig-uuid',
  basename: `${'a'.repeat(64)}.jpg`,
  position: 1,
  createdAt: '2026-12-06T09:00:00.000Z',
};

const plan = {
  id: 'plan-uuid',
  updatedAt: 1765000000000,
  deletedAt: null,
  planDate: '2026-12-12',
  spotId: 'spot-uuid',
  pegId: 'peg-uuid',
  windowStart: '2026-12-12T07:00:00.000Z',
  windowEnd: '2026-12-12T09:00:00.000Z',
  method: 'feeder',
  bait: 'pellet',
  rigId: null,
  tryKey: 'methodCited',
  tryParams: '{"params":{"method":"pole","count":"6"}}',
  rateLow: 0,
  rateHigh: 2.1,
  basisJson: '{"date":"2026-12-12"}',
  sessionId: null,
  verdictJson: null,
  scoredAt: null,
  createdAt: '2026-12-06T18:00:00.000Z',
};

describe('data columns', () => {
  test.each(Object.keys(SYNC_ROW_FIELDS))(
    'every %s field maps to a column the migrations create',
    async table => {
      const { client } = await syncDb();
      const { rows } = await client.execute(`PRAGMA table_info(${table})`);
      const created = new Set(rows.map(row => row['name']));
      // SAFETY: the keys of SYNC_ROW_FIELDS are the table names.
      const columns = dataColumns(table as SyncTableName);

      expect(columns.filter(column => !created.has(column))).toEqual([]);
    },
  );
});

const sampleRows: [SyncTableName, SyncRowInput][] = [
  ['session_events', event],
  ['pegs', peg],
  ['rigs', rig],
  ['rig_media', rigPhoto],
  ['session_plans', plan],
];

function sanitizeRowOrThrow(
  table: SyncTableName,
  input: SyncRowInput,
): SanitizedRow {
  const row = sanitizeRow(table, input, NOW_MS);
  if (!row) {
    throw new Error(`the ${table} row did not sanitize`);
  }

  return row;
}

describe('the migrated tables', () => {
  const key = 'e'.repeat(64);

  test.each(sampleRows)('round-trip a %s row', async (table, sample) => {
    const repo = syncRepositories((await syncDb()).db);

    await repo.upsertRows(table, key, [sanitizeRowOrThrow(table, sample)]);
    const { rows } = await repo.syncRows.listSince(table, key, 0);

    expect(rows.map(stored => syncRowFromDb(table, stored))).toEqual([sample]);
  });

  test.each(sampleRows)(
    'soft-delete a %s row that a newer push deletes',
    async (table, sample) => {
      const repo = syncRepositories((await syncDb()).db);
      const deleted = sanitizeRowOrThrow(table, {
        ...sample,
        updatedAt: Number(sample['updatedAt']) + 4000,
        deletedAt: '2026-12-06T09:14:04.000Z',
      });

      await repo.upsertRows(table, key, [sanitizeRowOrThrow(table, sample)]);
      const merged = await repo.upsertRows(table, key, [deleted]);

      expect(syncRowFromDb(table, merged[0] ?? {})).toEqual({
        ...sample,
        updatedAt: Number(sample['updatedAt']) + 4000,
        deletedAt: '2026-12-06T09:14:04.000Z',
      });
    },
  );

  test('a user with no rows has no data', async () => {
    const repo = syncRepositories((await syncDb()).db);

    expect(
      await repo.identities.userHasData(
        await repo.identities.ensureUserId(key),
      ),
    ).toBe(false);
  });

  test.each(Object.keys(SYNC_ROW_FIELDS))(
    'a user with only a %s row has data',
    async table => {
      const repo = syncRepositories((await syncDb()).db);
      // SAFETY: the keys of SYNC_ROW_FIELDS are the table names.
      const name = table as SyncTableName;

      await repo.upsertRows(name, key, [
        sanitizeRowOrThrow(name, { id: 'row', updatedAt: 1750000000000 }),
      ]);

      expect(
        await repo.identities.userHasData(
          await repo.identities.ensureUserId(key),
        ),
      ).toBe(true);
    },
  );
});
