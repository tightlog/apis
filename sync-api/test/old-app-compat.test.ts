import { describe, expect, test } from 'vitest';
import { SYNC_ROW_FIELDS } from '../src/http';
import { sanitizeRow, syncRowFromDb } from '../src/tables';
import { migratedDb } from './sqlite-db';
import { SyncRepo } from '../src/repo';
import type { SyncTableName } from '../src/http';

const APP_1_0_15_ROW_KEYS = {
  spots: ['name', 'waterType', 'latitude', 'longitude', 'notes', 'createdAt'],
  sessions: [
    'name',
    'startedAt',
    'endedAt',
    'notes',
    'rodCount',
    'setup',
    'createdAt',
  ],
  catches: [
    'species',
    'weightKg',
    'lengthCm',
    'caughtAt',
    'spotId',
    'sessionId',
    'method',
    'weather',
    'airTempC',
    'windKph',
    'pressureHpa',
    'latitude',
    'longitude',
    'released',
    'landed',
    'pinned',
    'bait',
    'hookBait',
    'peg',
    'swim',
    'rigId',
    'notes',
    'createdAt',
  ],
  catch_media: ['catchId', 'basename', 'kind', 'position', 'createdAt'],
} satisfies Record<
  Exclude<
    SyncTableName,
    'session_events' | 'pegs' | 'rigs' | 'rig_media' | 'session_plans'
  >,
  string[]
>;

const CATCH_KEYS_BY_GROUP = {
  'iOS 1.0.0': APP_1_0_15_ROW_KEYS.catches.filter(
    key => !['peg', 'swim', 'rigId'].includes(key),
  ),
  'iOS 1.0.1 to 1.0.13 and Android 1.0.0 to 1.0.1':
    APP_1_0_15_ROW_KEYS.catches.filter(key => !['peg', 'swim'].includes(key)),
  'iOS 1.0.14 to 1.0.15 and Android 1.0.2 to 1.0.3':
    APP_1_0_15_ROW_KEYS.catches,
};

describe('catch rows from every old app', () => {
  test.each(Object.entries(CATCH_KEYS_BY_GROUP))(
    'the server stores every catch field %s sends',
    (_group, keys) => {
      const known = Object.keys(SYNC_ROW_FIELDS.catches);

      expect(keys.filter(key => !known.includes(key))).toEqual([]);
    },
  );
});

describe('rows exactly as app 1.0.15 pushes them', () => {
  test.each(
    Object.keys(APP_1_0_15_ROW_KEYS) as (keyof typeof APP_1_0_15_ROW_KEYS)[],
  )('the server still stores every %s field the old app sends', table => {
    const known = Object.keys(SYNC_ROW_FIELDS[table]);

    expect(
      APP_1_0_15_ROW_KEYS[table].filter(key => !known.includes(key)),
    ).toEqual([]);
  });
});

const oldAppCatch = {
  id: 'catch-1-0-15',
  updatedAt: 1750000000000,
  deletedAt: null,
  species: 'Roach',
  weightKg: 0.2,
  lengthCm: null,
  caughtAt: '2026-11-01T08:00:00.000Z',
  spotId: null,
  sessionId: null,
  method: '',
  weather: '',
  airTempC: null,
  windKph: null,
  pressureHpa: null,
  latitude: null,
  longitude: null,
  released: true,
  landed: true,
  pinned: false,
  bait: '',
  hookBait: '',
  peg: '',
  swim: '',
  rigId: null,
  notes: '',
  createdAt: '2026-11-01T08:00:00.000Z',
};

const oldCatchPulled = {
  ...oldAppCatch,
  depthM: null,
  distanceM: null,
  quantity: 1,
  riverLevelM: null,
  riverTrend: null,
  pegId: null,
  timeUnknown: false,
};

describe('catch rows from an app before the catch quantity', () => {
  test('a catch the old app pushes is stored and pulled as one fish', async () => {
    const { db } = await migratedDb();
    const repo = new SyncRepo(db);
    const row = sanitizeRow('catches', oldAppCatch);
    if (!row) {
      throw new Error('the old catch did not sanitize');
    }

    await repo.upsertRows('catches', 'a'.repeat(64), [row]);
    const { rows } = await repo.listSince('catches', 'a'.repeat(64), 0);

    expect(rows.map(stored => syncRowFromDb('catches', stored))).toEqual([
      oldCatchPulled,
    ]);
  });

  test('a net an old app edits keeps its quantity', async () => {
    const { db } = await migratedDb();
    const repo = new SyncRepo(db);
    const key = 'b'.repeat(64);
    const net = sanitizeRow('catches', { ...oldAppCatch, quantity: 8 });
    const edited = sanitizeRow('catches', {
      ...oldAppCatch,
      updatedAt: oldAppCatch.updatedAt + 1000,
      notes: 'weighed at the scales',
    });
    if (!net || !edited) {
      throw new Error('a catch did not sanitize');
    }

    await repo.upsertRows('catches', key, [net]);
    const merged = await repo.upsertRows('catches', key, [edited]);

    expect(syncRowFromDb('catches', merged[0] ?? {})).toEqual({
      ...oldCatchPulled,
      updatedAt: oldAppCatch.updatedAt + 1000,
      notes: 'weighed at the scales',
      quantity: 8,
    });
  });
});

const OLD_APP_KEY = 'c'.repeat(64);

describe('an app before the session events', () => {
  test('the old app still pushes and pulls the other four tables when the logbook has session events', async () => {
    const { db } = await migratedDb();
    const repo = new SyncRepo(db);
    const event = sanitizeRow('session_events', {
      id: 'event-1',
      updatedAt: 1750000000000,
      deletedAt: null,
      sessionId: 'session-1',
      kind: 'bite',
      at: '2026-11-01T07:30:00.000Z',
      line: 'Far line',
      note: '',
      converted: false,
      createdAt: '2026-11-01T07:30:00.000Z',
    });
    const oldRows = {
      spots: { id: 'spot-1', name: 'Willow Lake' },
      sessions: { id: 'session-1', startedAt: '2026-11-01T07:00:00.000Z' },
      catches: oldAppCatch,
      catch_media: {
        id: 'media-1',
        catchId: oldAppCatch.id,
        basename: `${'d'.repeat(64)}.jpg`,
      },
    } satisfies Record<keyof typeof APP_1_0_15_ROW_KEYS, object>;
    if (!event) {
      throw new Error('the session event did not sanitize');
    }

    await repo.upsertRows('session_events', OLD_APP_KEY, [event]);
    const pulled: Record<string, string[]> = {};
    for (const [table, row] of Object.entries(oldRows)) {
      // SAFETY: the keys of oldRows are the four tables the old app syncs.
      const name = table as keyof typeof APP_1_0_15_ROW_KEYS;
      const sanitized = sanitizeRow(name, {
        updatedAt: 1750000000000,
        ...row,
      });
      if (!sanitized) {
        throw new Error(`the old ${table} row did not sanitize`);
      }

      await repo.upsertRows(name, OLD_APP_KEY, [sanitized]);
      const { rows } = await repo.listSince(name, OLD_APP_KEY, 0);
      pulled[table] = rows.map(stored => syncRowFromDb(name, stored).id);
    }

    expect(pulled).toEqual({
      spots: ['spot-1'],
      sessions: ['session-1'],
      catches: [oldAppCatch.id],
      catch_media: ['media-1'],
    });
  });
});

describe('session rows from an app before the session time zone', () => {
  test('the server accepts the row and pulls it back with no zone', async () => {
    const { db } = await migratedDb();
    const repo = new SyncRepo(db);
    const key = 'c'.repeat(64);
    const session = sanitizeRow('sessions', {
      id: 'session-before-zone',
      updatedAt: 1750000000000,
      deletedAt: null,
      name: null,
      startedAt: '2026-10-25T00:30:00.000Z',
      endedAt: '2026-10-25T04:30:00.000Z',
      notes: '',
      rodCount: null,
      setup: '',
      createdAt: '2026-10-25T00:30:00.000Z',
    });
    if (!session) {
      throw new Error('the old session did not sanitize');
    }

    await repo.upsertRows('sessions', key, [session]);
    const { rows } = await repo.listSince('sessions', key, 0);

    expect(
      rows.map(row => {
        const pulled = syncRowFromDb('sessions', row);
        return [pulled.id, pulled.startedAt, pulled.timeZone];
      }),
    ).toEqual([['session-before-zone', '2026-10-25T00:30:00.000Z', null]]);
  });
});

describe('rows from an app before the peg records', () => {
  test('a catch the old app edits keeps the peg a newer app linked', async () => {
    const { db } = await migratedDb();
    const repo = new SyncRepo(db);
    const key = 'd'.repeat(64);
    const linked = sanitizeRow('catches', { ...oldAppCatch, pegId: 'peg-14' });
    const edited = sanitizeRow('catches', {
      ...oldAppCatch,
      updatedAt: oldAppCatch.updatedAt + 1000,
      notes: 'on the far bank',
    });
    if (!linked || !edited) {
      throw new Error('a catch did not sanitize');
    }

    await repo.upsertRows('catches', key, [linked]);
    const merged = await repo.upsertRows('catches', key, [edited]);

    expect(syncRowFromDb('catches', merged[0] ?? {})).toEqual({
      ...oldCatchPulled,
      updatedAt: oldAppCatch.updatedAt + 1000,
      notes: 'on the far bank',
      pegId: 'peg-14',
    });
  });
});

describe('rows from an app before the rig sync', () => {
  test('a rig a newer app pushes resolves the rigId an old catch holds', async () => {
    const { db } = await migratedDb();
    const repo = new SyncRepo(db);
    const key = 'f'.repeat(64);
    const oldCatch = sanitizeRow('catches', { ...oldAppCatch, rigId: 'rig-1' });
    const rig = sanitizeRow('rigs', {
      id: 'rig-1',
      updatedAt: oldAppCatch.updatedAt + 1000,
      deletedAt: null,
      name: 'Waggler',
    });
    if (!oldCatch || !rig) {
      throw new Error('a row did not sanitize');
    }

    await repo.upsertRows('catches', key, [oldCatch]);
    await repo.upsertRows('rigs', key, [rig]);
    const catches = await repo.listSince('catches', key, 0);
    const rigs = await repo.listSince('rigs', key, 0);

    expect(catches.rows.map(row => syncRowFromDb('catches', row))).toEqual([
      { ...oldCatchPulled, rigId: 'rig-1' },
    ]);

    expect(
      rigs.rows.map(row => {
        const pulled = syncRowFromDb('rigs', row);
        return [pulled.id, pulled.name];
      }),
    ).toEqual([['rig-1', 'Waggler']]);
  });

  test('a rig edit without the structured fields keeps the ones a newer app saved', async () => {
    const { db } = await migratedDb();
    const repo = new SyncRepo(db);
    const key = 'e'.repeat(64);
    const structured = sanitizeRow('rigs', {
      id: 'rig-2',
      updatedAt: oldAppCatch.updatedAt,
      name: 'Feeder',
      hookSize: '16',
      hooklengthCm: 10,
      lineLb: 8,
      poleM: 11.5,
    });
    const edited = sanitizeRow('rigs', {
      id: 'rig-2',
      updatedAt: oldAppCatch.updatedAt + 1000,
      name: 'Method feeder',
    });
    if (!structured || !edited) {
      throw new Error('a rig did not sanitize');
    }

    await repo.upsertRows('rigs', key, [structured]);
    const merged = syncRowFromDb(
      'rigs',
      (await repo.upsertRows('rigs', key, [edited]))[0] ?? {},
    );

    expect({
      name: merged.name,
      hookSize: merged.hookSize,
      hooklengthCm: merged.hooklengthCm,
      lineLb: merged.lineLb,
      poleM: merged.poleM,
    }).toEqual({
      name: 'Method feeder',
      hookSize: '16',
      hooklengthCm: 10,
      lineLb: 8,
      poleM: 11.5,
    });
  });
});

describe('an ended session an old app still holds open', () => {
  test('the old app pushes it open and the server keeps it ended', async () => {
    const { db } = await migratedDb();
    const repo = new SyncRepo(db);
    const key = 'e'.repeat(64);
    const oldSession = {
      id: 'session-left-open',
      deletedAt: null,
      name: null,
      startedAt: '2026-11-01T07:00:00.000Z',
      notes: '',
      rodCount: null,
      setup: '',
      createdAt: '2026-11-01T07:00:00.000Z',
    };
    const ended = sanitizeRow('sessions', {
      ...oldSession,
      updatedAt: 1750000000000,
      endedAt: '2026-11-01T11:00:00.000Z',
    });
    const open = sanitizeRow('sessions', {
      ...oldSession,
      updatedAt: 1750000001000,
      endedAt: null,
    });
    if (!ended || !open) {
      throw new Error('a session did not sanitize');
    }

    await repo.upsertRows('sessions', key, [ended]);
    const merged = await repo.upsertRows('sessions', key, [open]);

    expect(syncRowFromDb('sessions', merged[0] ?? {}).endedAt).toBe(
      '2026-11-01T11:00:00.000Z',
    );
  });
});
