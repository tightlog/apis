import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import {
  newerThanLocal,
  resurrectionVerdict,
  tieLoss,
} from '../../app/src/core/sync/merge';
import { syncRepositories } from './__fixtures__/syncRepositories.fixture';
import type { SyncRepositories } from './__fixtures__/syncRepositories.fixture';
import {
  MAX_FUTURE_SKEW_MS,
  sanitizeRow,
  syncRowFromDb,
} from '../src/rows/tables';
import { syncDb } from './__fixtures__/syncRequest.fixture';

const KEY = 'c'.repeat(64);
const T0 = Date.parse('2026-08-19T06:00:00.000Z');
const BUCKET_MS = 1000;
const ROW_DATE = '2026-08-19T06:00:00.000Z';

interface SimRow {
  id: string;
  updatedAt: number;
  deletedAt: string | null;
  species: string;
}

interface Device {
  offsetMs: number;
  rows: Map<string, SimRow>;
  dirty: Set<string>;
  deletions: Map<string, number>;
  cursor: number;
}

type OpKind = 'edit' | 'delete' | 'push' | 'pull';

interface Op {
  device: 0 | 1;
  kind: OpKind;
  id: string;
  species: string;
  advance: number;
}

interface Schedule {
  offsets: [number, number];
  ops: Op[];
}

class SimServer {
  readonly acceptedDeletes = new Map<string, number>();
  nowMs = T0;
  private readonly repo: SyncRepositories;

  constructor(repo: SyncRepositories) {
    this.repo = repo;
  }

  async push(row: SimRow): Promise<SimRow | undefined> {
    const sanitized = sanitizeRow(
      'catches',
      {
        id: row.id,
        updatedAt: row.updatedAt,
        deletedAt: row.deletedAt,
        species: row.species,
        caughtAt: ROW_DATE,
        createdAt: ROW_DATE,
      },
      this.nowMs,
    );
    if (!sanitized) {
      return undefined;
    }

    const [readback] = await this.repo.upsertRows('catches', KEY, [sanitized]);
    if (!readback) {
      return undefined;
    }

    const merged = project(syncRowFromDb('catches', readback));
    const accepted =
      merged.updatedAt === sanitized.updatedAtMs &&
      merged.deletedAt === sanitized.deletedAt &&
      merged.species === row.species;
    if (accepted && merged.deletedAt !== null) {
      this.acceptedDeletes.set(row.id, merged.updatedAt);
    }

    const deletedAtMs = this.acceptedDeletes.get(row.id);
    if (
      accepted &&
      merged.deletedAt === null &&
      deletedAtMs !== undefined &&
      merged.updatedAt > deletedAtMs
    ) {
      this.acceptedDeletes.delete(row.id);
    }

    return merged;
  }

  async pull(afterSeq: number): Promise<{ rows: SimRow[]; cursor: number }> {
    const rows: SimRow[] = [];
    let cursor = afterSeq;
    for (;;) {
      const page = await this.repo.syncRows.listAfter('catches', KEY, cursor);
      rows.push(
        ...page.rows.map(row => project(syncRowFromDb('catches', row))),
      );
      cursor = page.cursor;
      if (!page.hasMore) {
        return { rows, cursor };
      }
    }
  }
}

function project(row: {
  id: string;
  updatedAt: number;
  deletedAt: string | null;
  species: string;
}): SimRow {
  return {
    id: row.id,
    updatedAt: row.updatedAt,
    deletedAt: row.deletedAt,
    species: row.species,
  };
}

function newDevice(offsetMs: number): Device {
  return {
    offsetMs,
    rows: new Map(),
    dirty: new Set(),
    deletions: new Map(),
    cursor: 0,
  };
}

function deviceNow(server: SimServer, device: Device): number {
  return server.nowMs + device.offsetMs;
}

function localStamps(device: Device): Map<string, number> {
  return new Map([...device.rows].map(([id, row]) => [id, row.updatedAt]));
}

function applyIncoming(device: Device, incoming: SimRow[]): void {
  for (const row of newerThanLocal(incoming, localStamps(device))) {
    if (row.deletedAt !== null) {
      if (device.rows.get(row.id)?.deletedAt === null) {
        device.rows.set(row.id, row);
      }

      continue;
    }

    const verdict = resurrectionVerdict(
      device.deletions.get(row.id) ?? null,
      row.updatedAt,
    );
    if (verdict === 'blocked') {
      continue;
    }

    if (verdict === 'clear-and-apply') {
      device.deletions.delete(row.id);
    }

    device.rows.set(row.id, row);
  }
}

function edit(server: SimServer, device: Device, op: Op): void {
  const existing = device.rows.get(op.id);
  const unseen = !existing && !device.deletions.has(op.id);
  if (!unseen && existing?.deletedAt !== null) {
    return;
  }

  device.rows.set(op.id, {
    id: op.id,
    updatedAt: deviceNow(server, device),
    deletedAt: null,
    species: op.species,
  });
  device.dirty.add(op.id);
}

function softDelete(server: SimServer, device: Device, op: Op): void {
  const existing = device.rows.get(op.id);
  if (!existing || existing.deletedAt !== null) {
    return;
  }

  const stamp = deviceNow(server, device);
  device.rows.set(op.id, {
    ...existing,
    updatedAt: stamp,
    deletedAt: new Date(stamp).toISOString(),
  });
  device.deletions.set(op.id, stamp);
  device.dirty.add(op.id);
}

async function push(server: SimServer, device: Device): Promise<void> {
  const dirty = [...device.dirty];
  for (const id of dirty) {
    device.dirty.delete(id);
    const pushed = device.rows.get(id);
    if (!pushed) {
      continue;
    }

    const merged = await server.push(pushed);
    if (!merged) {
      continue;
    }

    const local = device.rows.get(id);
    if (
      local &&
      local.updatedAt === pushed.updatedAt &&
      merged.updatedAt < pushed.updatedAt
    ) {
      device.rows.set(id, { ...local, updatedAt: merged.updatedAt });
    }

    const ledgerMs = device.deletions.get(id);
    if (
      pushed.deletedAt !== null &&
      merged.deletedAt !== null &&
      ledgerMs !== undefined &&
      ledgerMs > merged.updatedAt
    ) {
      device.deletions.set(id, merged.updatedAt);
    }

    if (tieLoss('catches', pushed, merged)) {
      const tied = device.rows.get(id);
      if (tied && tied.updatedAt === merged.updatedAt) {
        device.rows.set(id, { ...tied, updatedAt: merged.updatedAt - 1 });
      }

      if (merged.deletedAt === null) {
        device.deletions.delete(id);
      }
    }

    applyIncoming(device, [merged]);
  }
}

async function pull(server: SimServer, device: Device): Promise<void> {
  const { rows, cursor } = await server.pull(device.cursor);
  applyIncoming(device, rows);
  device.cursor = cursor;
}

function liveRows(rows: Iterable<SimRow>): SimRow[] {
  return [...rows]
    .filter(row => row.deletedAt === null)
    .sort((a, b) => a.id.localeCompare(b.id));
}

function snapshot(device: Device): string {
  return JSON.stringify(
    [...device.rows].sort(([a], [b]) => a.localeCompare(b)),
  );
}

async function quiesce(server: SimServer, devices: Device[]): Promise<void> {
  for (const device of devices) {
    while (device.dirty.size > 0) {
      await push(server, device);
    }
  }

  for (const device of devices) {
    let before = '';
    while (before !== snapshot(device)) {
      before = snapshot(device);
      await pull(server, device);
    }
  }
}

async function simulate(
  schedule: Schedule,
): Promise<{ server: SimServer; devices: Device[]; serverRows: SimRow[] }> {
  const { db } = await syncDb();
  const server = new SimServer(syncRepositories(db));
  const devices = schedule.offsets.map(newDevice);

  for (const op of schedule.ops) {
    server.nowMs += op.advance * BUCKET_MS;
    const device = devices[op.device];
    if (!device) {
      continue;
    }

    switch (op.kind) {
      case 'edit': {
        edit(server, device, op);
        break;
      }
      case 'delete': {
        softDelete(server, device, op);
        break;
      }
      case 'push': {
        await push(server, device);
        break;
      }
      case 'pull': {
        await pull(server, device);
        break;
      }
      default: {
        op.kind satisfies never;
      }
    }
  }

  await quiesce(server, devices);
  return { server, devices, serverRows: (await server.pull(0)).rows };
}

async function runSchedule(schedule: Schedule): Promise<void> {
  const { server, devices, serverRows } = await simulate(schedule);
  const serverLive = liveRows(serverRows);
  for (const device of devices) {
    expect(liveRows(device.rows.values())).toEqual(serverLive);
  }

  for (const id of server.acceptedDeletes.keys()) {
    expect(serverLive.some(row => row.id === id)).toBe(false);
    for (const device of devices) {
      expect(device.rows.get(id)?.deletedAt ?? 'gone').not.toBeNull();
    }
  }
}

const offsetArb = fc.constantFrom(
  -90_000,
  -30_000,
  0,
  0,
  30_000,
  65_000,
  90_000,
);

const opArb: fc.Arbitrary<Op> = fc.record({
  device: fc.constantFrom<0 | 1>(0, 1),
  kind: fc.constantFrom<OpKind>(
    'edit',
    'edit',
    'delete',
    'push',
    'push',
    'pull',
  ),
  id: fc.constantFrom('c1', 'c2', 'c3'),
  species: fc.oneof(
    fc.constantFrom('Tench', 'Bream', 'Roach'),
    fc.string({ minLength: 1, maxLength: 12 }).filter(s => s.trim() !== ''),
  ),
  advance: fc.constantFrom(0, 0, 1, 2),
});

const scheduleArb: fc.Arbitrary<Schedule> = fc.record({
  offsets: fc.tuple(offsetArb, offsetArb),
  ops: fc.array(opArb, { minLength: 1, maxLength: 30 }),
});

describe('two-device sync simulation', () => {
  test('a catch logged offline and pushed late reaches a device that pulled after it was logged', async () => {
    const { devices, serverRows } = await simulate({
      offsets: [0, 0],
      ops: [
        { device: 0, kind: 'edit', id: 'c1', species: 'Tench', advance: 0 },
        { device: 1, kind: 'edit', id: 'c2', species: 'Roach', advance: 1 },
        { device: 1, kind: 'push', id: 'c2', species: '', advance: 0 },
        { device: 1, kind: 'pull', id: 'c2', species: '', advance: 1 },
        { device: 0, kind: 'push', id: 'c1', species: '', advance: 1 },
        { device: 1, kind: 'pull', id: 'c1', species: '', advance: 0 },
      ],
    });

    expect(serverRows.map(row => row.id).sort()).toEqual(['c1', 'c2']);

    expect([...(devices[1]?.rows.keys() ?? [])].sort()).toEqual(['c1', 'c2']);
  });

  test('a clamped push that loses an equal clamped stamp adopts the server copy', async () => {
    const { devices, serverRows } = await simulate({
      offsets: [65_000, 65_000],
      ops: [
        { device: 0, kind: 'edit', id: 'c1', species: 'Tench', advance: 0 },
        { device: 1, kind: 'edit', id: 'c1', species: 'Roach', advance: 0 },
        { device: 0, kind: 'push', id: 'c1', species: '', advance: 0 },
        { device: 1, kind: 'push', id: 'c1', species: '', advance: 0 },
      ],
    });
    const ceiling = T0 + MAX_FUTURE_SKEW_MS;
    const tench: SimRow = {
      id: 'c1',
      updatedAt: ceiling,
      deletedAt: null,
      species: 'Tench',
    };
    expect(serverRows).toEqual([tench]);

    expect([...(devices[0]?.rows.values() ?? [])]).toEqual([tench]);

    expect([...(devices[1]?.rows.values() ?? [])]).toEqual([tench]);
  });

  test('a clamped delete lowers the deletion ledger to the server stamp and yields to a newer edit from the other device', async () => {
    const { devices, serverRows } = await simulate({
      offsets: [90_000, 0],
      ops: [
        { device: 0, kind: 'edit', id: 'c1', species: 'Tench', advance: 0 },
        { device: 0, kind: 'push', id: 'c1', species: '', advance: 0 },
        { device: 1, kind: 'pull', id: 'c1', species: '', advance: 0 },
        { device: 0, kind: 'delete', id: 'c1', species: '', advance: 1 },
        { device: 0, kind: 'push', id: 'c1', species: '', advance: 0 },
        { device: 1, kind: 'edit', id: 'c1', species: 'Roach', advance: 69 },
        { device: 1, kind: 'push', id: 'c1', species: '', advance: 0 },
      ],
    });
    const roach: SimRow = {
      id: 'c1',
      updatedAt: T0 + 70_000,
      deletedAt: null,
      species: 'Roach',
    };
    expect(serverRows).toEqual([roach]);

    expect([...(devices[1]?.rows.values() ?? [])]).toEqual([roach]);

    expect([...(devices[0]?.rows.values() ?? [])]).toEqual([roach]);

    expect(devices[0]?.deletions.has('c1')).toBe(false);
  });

  test(
    'devices converge on the server rows and a pushed delete stays deleted',
    { timeout: 60_000 },
    async () => {
      expect(MAX_FUTURE_SKEW_MS).toBe(60_000);
      await fc.assert(fc.asyncProperty(scheduleArb, runSchedule), {
        seed: 42,
        numRuns: 50,
      });
    },
  );
});
