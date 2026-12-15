import { chunk, placeholders } from '@tightlog/worker-utils/sql';
import type { Db, SqlRow, Statement } from '@tightlog/worker-utils/sql';
import { fail } from '../api';
import { USER_ID_BY_KEY_HASH } from '../database/user-id-by-key-hash';
import { DIGEST_MODULUS, SYNC_TABLE_NAMES } from '../http';
import type { SyncTableName, TableDigest } from '../http';
import { PULL_PAGE_SIZE } from '../rows/cursor';
import { dataColumns, neverCleared } from '../rows/tables';
import type { SanitizedRow } from '../rows/tables';
import type {
  AfterPage,
  SincePage,
  SyncRowRepository,
} from './interfaces/sync-row-repository';

const UPSERT_CHUNK = 50;

const MAX_BOUNDARY_COHORT = 2_000;

function syncSelectColumns(table: SyncTableName): string {
  return ['id', ...dataColumns(table), 'updated_at_ms', 'deleted_at'].join(
    ', ',
  );
}

export class TursoSyncRowRepository implements SyncRowRepository {
  private readonly db: Db;

  constructor(db: Db) {
    this.db = db;
  }

  async listSince(
    table: SyncTableName,
    keyHash: string,
    sinceMs: number,
  ): Promise<SincePage> {
    const columns = syncSelectColumns(table);
    const rows = await this.db.query(
      `SELECT user_id, ${columns} FROM ${table}
         WHERE user_id = ${USER_ID_BY_KEY_HASH} AND updated_at_ms > ?
         ORDER BY updated_at_ms ASC
         LIMIT ?`,
      [keyHash, sinceMs, PULL_PAGE_SIZE],
    );

    if (rows.length < PULL_PAGE_SIZE) {
      return { rows, nextSince: null };
    }

    // SAFETY: updated_at_ms is an INTEGER column, and the SELECT above reads it.
    const boundaryMs = rows.at(-1)?.['updated_at_ms'] as number;
    const firstRow = rows[0];
    if (!firstRow) {
      return { rows, nextSince: null };
    }

    // SAFETY: user_id is a TEXT column, and the page above selects it.
    const group = await this.db.query(
      `SELECT ${columns} FROM ${table}
         WHERE user_id = ? AND updated_at_ms = ?
         ORDER BY id ASC
         LIMIT ?`,
      [firstRow['user_id'] as string, boundaryMs, MAX_BOUNDARY_COHORT],
    );

    if (group.length >= MAX_BOUNDARY_COHORT) {
      return fail('sync_boundary_overflow');
    }

    const seen = new Set(rows.map(row => row['id']));
    for (const row of group) {
      if (!seen.has(row['id'])) {
        rows.push(row);
      }
    }

    return { rows, nextSince: boundaryMs };
  }

  async listAfter(
    table: SyncTableName,
    keyHash: string,
    afterSeq: number,
  ): Promise<AfterPage> {
    const rows = await this.db.query(
      `SELECT ${syncSelectColumns(table)}, server_seq FROM ${table}
         WHERE user_id = ${USER_ID_BY_KEY_HASH} AND server_seq > ?
         ORDER BY server_seq ASC
         LIMIT ?`,
      [keyHash, afterSeq, PULL_PAGE_SIZE],
    );
    // SAFETY: server_seq is an INTEGER NOT NULL column, and the SELECT above reads it.
    const last = rows.at(-1)?.['server_seq'] as number | undefined;
    return {
      rows,
      cursor: last ?? afterSeq,
      hasMore: rows.length === PULL_PAGE_SIZE,
    };
  }

  async tableDigests(
    keyHash: string,
  ): Promise<Record<SyncTableName, TableDigest>> {
    const statements = SYNC_TABLE_NAMES.map(table => ({
      sql: `SELECT COUNT(*) AS count,
                  COALESCE(SUM(updated_at_ms % ${DIGEST_MODULUS}), 0) AS hash
           FROM ${table}
           WHERE user_id = ${USER_ID_BY_KEY_HASH} AND deleted_at IS NULL`,
      args: [keyHash],
    }));

    const batches = await this.db.batch(statements);
    // SAFETY: the loop below sets every table before digests is returned.
    const digests = {} as Record<SyncTableName, TableDigest>;
    for (const [index, table] of SYNC_TABLE_NAMES.entries()) {
      const row = batches[index]?.rows[0];
      digests[table] = {
        count: Number(row?.['count'] ?? 0),
        hash: Number(row?.['hash'] ?? 0),
      };
    }

    return digests;
  }

  async upsertRows(
    table: SyncTableName,
    userId: string,
    rows: SanitizedRow[],
  ): Promise<SqlRow[]> {
    if (rows.length === 0) {
      return [];
    }

    const columns = dataColumns(table);
    const columnCount = columns.length;
    const valueSlots = Array.from(
      { length: columnCount + 4 },
      (_, i) => `?${i + 1}`,
    ).join(', ');
    const seqOffset = columnCount + 5;
    const sentFrom = columnCount + 6;

    const updates = columns
      .map((column, i) => {
        const incoming = neverCleared(table, column)
          ? `COALESCE(excluded.${column}, ${table}.${column})`
          : `excluded.${column}`;
        return `${column} = CASE WHEN ?${sentFrom + i} THEN ${incoming} ELSE ${table}.${column} END`;
      })
      .join(', ');

    const sql = `
      INSERT INTO ${table} (user_id, id, ${columns.join(', ')}, updated_at_ms, deleted_at, server_seq)
      VALUES (${valueSlots},
        COALESCE((SELECT seq FROM sync_seq WHERE table_name = '${table}'), 0) + ?${seqOffset})
      ON CONFLICT (user_id, id) DO UPDATE SET
        ${updates},
        updated_at_ms = excluded.updated_at_ms,
        deleted_at = excluded.deleted_at,
        server_seq = excluded.server_seq
      WHERE excluded.updated_at_ms > ${table}.updated_at_ms`;

    const advanceSeqSql = `INSERT INTO sync_seq (table_name, seq) VALUES ('${table}', ?)
       ON CONFLICT (table_name) DO UPDATE SET seq = seq + excluded.seq`;
    const readColumns = syncSelectColumns(table);
    const merged: SqlRow[] = [];

    for (const part of chunk(rows, { size: UPSERT_CHUNK })) {
      const statements: Statement[] = part.map((row, index) => ({
        sql,
        args: [
          userId,
          row.id,
          ...row.values,
          row.updatedAtMs,
          row.deletedAt,
          index + 1,
          ...row.sent.map(sent => (sent ? 1 : 0)),
        ],
      }));
      statements.push({ sql: advanceSeqSql, args: [part.length] });

      const ids = part.map(row => row.id);
      statements.push({
        sql: `SELECT ${readColumns} FROM ${table}
             WHERE user_id = ? AND id IN (${placeholders(ids)})`,
        args: [userId, ...ids],
      });

      const batches = await this.db.batch(statements);
      const readback = batches.at(-1);
      if (readback) {
        merged.push(...readback.rows);
      }
    }

    await this.db.exec(
      `UPDATE users SET last_synced_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
         WHERE id = ?`,
      [userId],
    );

    return merged;
  }
}
