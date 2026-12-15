import type { Client } from '@libsql/client';
import { beforeEach, describe, expect, test } from 'vitest';
import type { Db } from '@tightlog/worker-utils/sql';
import type { SyncTableName, SyncTableRow } from '../src/http';
import { epochMs } from '../src/http';
import { syncRepositories } from './__fixtures__/syncRepositories.fixture';
import type { SyncRepositories } from './__fixtures__/syncRepositories.fixture';
import { sanitizeRow, syncRowFromDb } from '../src/rows/tables';
import type { SanitizedRow, SyncRowInput } from '../src/rows/tables';
import { catchRow } from './__fixtures__/catchRow.fixture';
import { syncDb } from './__fixtures__/syncRequest.fixture';

const KEY = 'a'.repeat(64);
const OTHER_KEY = 'b'.repeat(64);

function rowMaker(table: SyncTableName, base: SyncRowInput) {
  return (
    id: string,
    updatedAt: number,
    overrides: SyncRowInput = {},
  ): SanitizedRow => {
    const row = sanitizeRow(
      table,
      { id, updatedAt, ...base, ...overrides },
      updatedAt,
    );
    if (!row) {
      throw new Error(`row ${id} did not sanitize`);
    }

    return row;
  };
}

const sessionRow = rowMaker('sessions', {
  startedAt: '2026-08-19T06:00:00.000Z',
  createdAt: '2026-08-19T06:00:00.000Z',
});

const spotRow = rowMaker('spots', {
  name: 'Aeron at Aberaeron',
  createdAt: '2026-08-19T06:00:00.000Z',
});

let client: Client;
let db: Db;
let repo: SyncRepositories;

beforeEach(async () => {
  ({ client, db } = await syncDb());
  repo = syncRepositories(db);
});

async function speciesOf(id: string): Promise<string | null> {
  const res = await client.execute({
    sql: 'SELECT species FROM catches WHERE id = ?',
    args: [id],
  });

  return (res.rows[0]?.[0] as string) ?? null;
}

async function rowCount(table: string): Promise<number> {
  const res = await client.execute(`SELECT COUNT(*) FROM ${table}`);
  return Number(res.rows[0]?.[0] ?? 0);
}

async function lastSyncedAt(keyHash: string): Promise<string | null> {
  const res = await client.execute({
    sql: 'SELECT last_synced_at FROM users WHERE key_hash = ?',
    args: [keyHash],
  });
  return (res.rows[0]?.[0] as string | null) ?? null;
}

describe('the merge rule', () => {
  test('a first push creates the row and hands it back', async () => {
    const merged = await repo.upsertRows('catches', KEY, [
      catchRow('c1', 1000),
    ]);

    expect(merged.length).toBe(1);
    const first = merged[0];
    if (first === undefined) {
      throw new Error('expected a merged row');
    }

    expect(syncRowFromDb('catches', first)['species']).toEqual('Tench');

    expect(await rowCount('catches')).toBe(1);
  });

  test('a newer push wins', async () => {
    await repo.upsertRows('catches', KEY, [catchRow('c1', 1000)]);

    await repo.upsertRows('catches', KEY, [
      catchRow('c1', 2000, { species: 'Bream' }),
    ]);

    expect(await speciesOf('c1')).toEqual('Bream');
  });

  test('an older push loses and gets the stored row back', async () => {
    await repo.upsertRows('catches', KEY, [
      catchRow('c1', 2000, { species: 'Bream' }),
    ]);

    const merged = await repo.upsertRows('catches', KEY, [
      catchRow('c1', 1000, { species: 'Stale' }),
    ]);

    expect(await speciesOf('c1')).toEqual('Bream');
    const first = merged[0];
    if (first === undefined) {
      throw new Error('expected a merged row');
    }

    expect(syncRowFromDb('catches', first)['species']).toEqual('Bream');
  });

  test('an equal-stamp push loses the tie: the first write to reach the server wins', async () => {
    await repo.upsertRows('catches', KEY, [
      catchRow('c1', 2000, { species: 'Bream' }),
    ]);

    await repo.upsertRows('catches', KEY, [
      catchRow('c1', 2000, { species: 'Other' }),
    ]);

    expect(await speciesOf('c1')).toEqual('Bream');
  });
});

describe('a push from an older app', () => {
  test('keeps the fields a newer app saved that the older app does not send', async () => {
    await repo.upsertRows('catches', KEY, [
      catchRow('c1', 1000, { peg: '14', swim: 'Lily bed', rigId: 'rig-1' }),
    ]);

    const merged = await repo.upsertRows('catches', KEY, [
      catchRow('c1', 2000, { species: 'Bream' }),
    ]);
    const stored = syncRowFromDb('catches', merged[0] ?? {});

    expect({
      species: stored['species'],
      peg: stored['peg'],
      swim: stored['swim'],
      rigId: stored['rigId'],
    }).toEqual({
      species: 'Bream',
      peg: '14',
      swim: 'Lily bed',
      rigId: 'rig-1',
    });
  });

  test('keeps the depth and distance a newer app saved', async () => {
    await repo.upsertRows('catches', KEY, [
      catchRow('c1', 1000, { depthM: 1.8, distanceM: 32 }),
    ]);

    const merged = await repo.upsertRows('catches', KEY, [
      catchRow('c1', 2000, { species: 'Bream' }),
    ]);
    const stored = syncRowFromDb('catches', merged[0] ?? {});

    expect({
      depthM: stored['depthM'],
      distanceM: stored['distanceM'],
    }).toEqual({ depthM: 1.8, distanceM: 32 });
  });

  test('a depth the newer app clears is cleared', async () => {
    await repo.upsertRows('catches', KEY, [
      catchRow('c1', 1000, { depthM: 1.8 }),
    ]);

    const merged = await repo.upsertRows('catches', KEY, [
      catchRow('c1', 2000, { depthM: null }),
    ]);

    expect(syncRowFromDb('catches', merged[0] ?? {})['depthM']).toEqual(null);
  });

  test('a field the newer app sends empty still clears it', async () => {
    await repo.upsertRows('catches', KEY, [
      catchRow('c1', 1000, { peg: '14' }),
    ]);

    const merged = await repo.upsertRows('catches', KEY, [
      catchRow('c1', 2000, { peg: '' }),
    ]);

    expect(syncRowFromDb('catches', merged[0] ?? {})['peg']).toEqual('');
  });
});

describe('a session push from an older app', () => {
  test('keeps the spot, peg and readings a newer app saved', async () => {
    await repo.upsertRows('sessions', KEY, [
      sessionRow('s1', 1000, {
        spotId: 'spot-willow',
        peg: '14',
        swim: 'Island',
        weather: 'overcast',
        airTempC: 9,
        windKph: 19,
        pressureHpa: 1003,
      }),
    ]);

    const merged = await repo.upsertRows('sessions', KEY, [
      sessionRow('s1', 2000, { name: 'Dawn' }),
    ]);
    const stored = syncRowFromDb('sessions', merged[0] ?? {});

    expect({
      name: stored.name,
      spotId: stored.spotId,
      peg: stored.peg,
      swim: stored.swim,
      weather: stored.weather,
      airTempC: stored.airTempC,
      windKph: stored.windKph,
      pressureHpa: stored.pressureHpa,
    }).toEqual({
      name: 'Dawn',
      spotId: 'spot-willow',
      peg: '14',
      swim: 'Island',
      weather: 'overcast',
      airTempC: 9,
      windKph: 19,
      pressureHpa: 1003,
    });
  });

  test('a spot the newer app clears is cleared', async () => {
    await repo.upsertRows('sessions', KEY, [
      sessionRow('s1', 1000, { spotId: 'spot-willow' }),
    ]);

    const merged = await repo.upsertRows('sessions', KEY, [
      sessionRow('s1', 2000, { spotId: null }),
    ]);

    expect(syncRowFromDb('sessions', merged[0] ?? {}).spotId).toBeNull();
  });
});

describe('an ended session', () => {
  const endedAt = '2026-08-19T10:00:00.000Z';

  test('a newer open copy keeps the stored end and hands the ended copy back', async () => {
    await repo.upsertRows('sessions', KEY, [
      sessionRow('s1', 1000, { endedAt }),
    ]);

    const merged = await repo.upsertRows('sessions', KEY, [
      sessionRow('s1', 2000, { endedAt: null, notes: 'two rods out' }),
    ]);
    const stored = syncRowFromDb('sessions', merged[0] ?? {});

    expect({
      endedAt: stored.endedAt,
      notes: stored.notes,
      updatedAt: stored.updatedAt,
    }).toEqual({ endedAt, notes: 'two rods out', updatedAt: epochMs(2000) });
  });

  test('a newer end time replaces the stored one', async () => {
    await repo.upsertRows('sessions', KEY, [
      sessionRow('s1', 1000, { endedAt }),
    ]);

    const merged = await repo.upsertRows('sessions', KEY, [
      sessionRow('s1', 2000, { endedAt: '2026-08-19T09:30:00.000Z' }),
    ]);

    expect(syncRowFromDb('sessions', merged[0] ?? {}).endedAt).toBe(
      '2026-08-19T09:30:00.000Z',
    );
  });
});

describe('a session push from an app before the match result', () => {
  test('keeps the match result a newer app saved', async () => {
    await repo.upsertRows('sessions', KEY, [
      sessionRow('s1', 1000, {
        peg: '14',
        competitionId: 'comp-willow',
        section: 'B',
        matchTotalKg: 14.288,
        matchRank: 3,
        matchSectionRank: 1,
        matchFieldSize: 24,
        matchDnw: false,
        matchPoints: 3,
      }),
    ]);

    const merged = await repo.upsertRows('sessions', KEY, [
      sessionRow('s1', 2000, { name: 'Winter League round 3', peg: '14' }),
    ]);
    const stored = syncRowFromDb('sessions', merged[0] ?? {});

    expect({
      name: stored.name,
      competitionId: stored.competitionId,
      section: stored.section,
      matchTotalKg: stored.matchTotalKg,
      matchRank: stored.matchRank,
      matchSectionRank: stored.matchSectionRank,
      matchFieldSize: stored.matchFieldSize,
      matchDnw: stored.matchDnw,
      matchPoints: stored.matchPoints,
    }).toEqual({
      name: 'Winter League round 3',
      competitionId: 'comp-willow',
      section: 'B',
      matchTotalKg: 14.288,
      matchRank: 3,
      matchSectionRank: 1,
      matchFieldSize: 24,
      matchDnw: false,
      matchPoints: 3,
    });
  });

  test('a DNW the newer app saved stays a DNW', async () => {
    await repo.upsertRows('sessions', KEY, [
      sessionRow('s1', 1000, { matchDnw: true, matchRank: 24 }),
    ]);

    const merged = await repo.upsertRows('sessions', KEY, [
      sessionRow('s1', 2000, { notes: 'blank day' }),
    ]);
    const stored = syncRowFromDb('sessions', merged[0] ?? {});

    expect([stored.notes, stored.matchDnw, stored.matchRank]).toEqual([
      'blank day',
      true,
      24,
    ]);
  });
});

describe('a push from an app before the river gauge and level', () => {
  test('keeps the gauge and alerts a newer app saved on the spot', async () => {
    await repo.upsertRows('spots', KEY, [
      spotRow('sp1', 1000, {
        gaugeId: 'nrw:4078',
        gaugeName: 'Aberaeron',
        alertAboveM: 1,
        alertBelowM: 0.4,
      }),
    ]);

    const merged = await repo.upsertRows('spots', KEY, [
      spotRow('sp1', 2000, { notes: 'deeper on the bend' }),
    ]);
    const stored = syncRowFromDb('spots', merged[0] ?? {});

    expect({
      notes: stored.notes,
      gaugeId: stored.gaugeId,
      gaugeName: stored.gaugeName,
      alertAboveM: stored.alertAboveM,
      alertBelowM: stored.alertBelowM,
    }).toEqual({
      notes: 'deeper on the bend',
      gaugeId: 'nrw:4078',
      gaugeName: 'Aberaeron',
      alertAboveM: 1,
      alertBelowM: 0.4,
    });
  });

  test('keeps the river level a newer app saved on the catch', async () => {
    await repo.upsertRows('catches', KEY, [
      catchRow('c1', 1000, { riverLevelM: 0.812, riverTrend: 'rising' }),
    ]);

    const merged = await repo.upsertRows('catches', KEY, [
      catchRow('c1', 2000, { notes: 'on the crease' }),
    ]);
    const stored = syncRowFromDb('catches', merged[0] ?? {});

    expect([stored.notes, stored.riverLevelM, stored.riverTrend]).toEqual([
      'on the crease',
      0.812,
      'rising',
    ]);
  });

  test('keeps the zone a newer app saved when an older app edits the session', async () => {
    await repo.upsertRows('sessions', KEY, [
      sessionRow('s1', 1000, { timeZone: 'Australia/Sydney' }),
    ]);

    const merged = await repo.upsertRows('sessions', KEY, [
      sessionRow('s1', 2000, { name: 'Evening' }),
    ]);
    const stored = syncRowFromDb('sessions', merged[0] ?? {});

    expect([stored.name, stored.timeZone]).toEqual([
      'Evening',
      'Australia/Sydney',
    ]);
  });

  test('keeps the river level a newer app saved on the session', async () => {
    await repo.upsertRows('sessions', KEY, [
      sessionRow('s1', 1000, { riverLevelM: 1.2, riverTrend: 'steady' }),
    ]);

    const merged = await repo.upsertRows('sessions', KEY, [
      sessionRow('s1', 2000, { name: 'Evening' }),
    ]);
    const stored = syncRowFromDb('sessions', merged[0] ?? {});

    expect([stored.name, stored.riverLevelM, stored.riverTrend]).toEqual([
      'Evening',
      1.2,
      'steady',
    ]);
  });
});

describe('replaying a push', () => {
  test('the same batch sent twice leaves one row', async () => {
    const rows = [catchRow('c1', 1000), catchRow('c2', 1000)];

    await repo.upsertRows('catches', KEY, rows);
    await repo.upsertRows('catches', KEY, rows);

    expect(await rowCount('catches')).toBe(2);
  });

  test('a replay after a timeout returns the same winners', async () => {
    const rows = [catchRow('c1', 1000)];
    const first = await repo.upsertRows('catches', KEY, rows);

    const second = await repo.upsertRows('catches', KEY, rows);

    const secondRow = second[0];
    const firstRow = first[0];
    if (secondRow === undefined || firstRow === undefined) {
      throw new Error('expected merged rows');
    }

    expect(syncRowFromDb('catches', secondRow)).toEqual(
      syncRowFromDb('catches', firstRow),
    );
  });

  test('a soft-delete replayed does not resurrect the row', async () => {
    await repo.upsertRows('catches', KEY, [catchRow('c1', 1000)]);
    const softDelete = catchRow('c1', 2000, {
      deletedAt: '2026-08-19T10:00:00.000Z',
    });

    await repo.upsertRows('catches', KEY, [softDelete]);
    await repo.upsertRows('catches', KEY, [softDelete]);

    const res = await client.execute('SELECT deleted_at FROM catches');
    expect(res.rows.length).toBe(1);

    expect(res.rows[0]?.[0]).toEqual('2026-08-19T10:00:00.000Z');
  });
});

describe('one identity cannot reach another', () => {
  test('the same row id under two keys stays two rows', async () => {
    await repo.upsertRows('catches', KEY, [
      catchRow('c1', 1000, { species: 'Mine' }),
    ]);

    await repo.upsertRows('catches', OTHER_KEY, [
      catchRow('c1', 5000, { species: 'Theirs' }),
    ]);

    expect(await rowCount('catches')).toBe(2);
    const { rows } = await repo.syncRows.listSince('catches', KEY, 0);
    expect(rows.length).toBe(1);

    expect(rows[0]?.['species']).toEqual('Mine');
  });
});

describe('catch round trip', () => {
  const stored: SyncTableRow<'catches'> = {
    id: 'c1',
    updatedAt: epochMs(1000),
    deletedAt: null,
    species: 'Tench',
    weightKg: null,
    lengthCm: null,
    caughtAt: '2026-08-19T08:00:00.000Z',
    timeUnknown: false,
    spotId: null,
    sessionId: null,
    method: '',
    weather: '',
    airTempC: null,
    windKph: null,
    pressureHpa: null,
    latitude: null,
    longitude: null,
    released: false,
    landed: true,
    pinned: false,
    bait: '',
    hookBait: '',
    pegId: null,
    peg: '',
    swim: '',
    depthM: null,
    distanceM: null,
    rigId: null,
    quantity: 1,
    riverLevelM: null,
    riverTrend: null,
    notes: '',
    createdAt: '2026-08-19T08:00:00.000Z',
  };

  test('a catch with a depth and a distance', async () => {
    await repo.upsertRows('catches', KEY, [
      catchRow('c1', 1000, { depthM: 1.8, distanceM: 32 }),
    ]);
    const { rows } = await repo.syncRows.listSince('catches', KEY, 0);
    expect(rows.map(row => syncRowFromDb('catches', row))).toEqual([
      { ...stored, depthM: 1.8, distanceM: 32 },
    ]);
  });
});

describe('large pushes', () => {
  test('returns every winner', async () => {
    const rows = Array.from({ length: 150 }, (_, i) =>
      catchRow(`row-${i}`, 1_000 + i),
    );

    const merged = await repo.upsertRows('catches', KEY, rows);

    expect(new Set(merged.map(row => row['id']))).toEqual(
      new Set(rows.map(row => row.id)),
    );

    expect(await rowCount('catches')).toBe(150);

    expect(await lastSyncedAt(KEY)).not.toBeNull();
  });

  test('returns [] for an empty push without creating a user', async () => {
    const merged = await repo.upsertRows('catches', KEY, []);

    expect(merged).toEqual([]);

    expect(await rowCount('users')).toBe(0);

    expect(await rowCount('catches')).toBe(0);
  });
});
