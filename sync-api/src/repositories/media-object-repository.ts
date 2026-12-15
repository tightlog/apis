import { numberedPlaceholders, placeholders } from '@tightlog/worker-utils/sql';
import type { Db } from '@tightlog/worker-utils/sql';
import { mediaTables } from '../rows/tables';
import type {
  MediaObjectInput,
  MediaObjectRepository,
  MediaQuota,
  MediaUsage,
  SweptMediaObject,
} from './interfaces/media-object-repository';

const MEDIA_UNREFERENCED_SQL = mediaTables
  .map(
    table => `AND NOT EXISTS (
    SELECT 1 FROM ${table} m
    WHERE m.user_id = mo.user_id AND m.basename = mo.basename
  )`,
  )
  .join('\n');

interface MediaObjectRow {
  user_id: string;
  basename: string;
  bytes: number;
  content_type: string;
  created_at: string;
  committed: number;
}

function sweptFromRow(row: MediaObjectRow): SweptMediaObject {
  return {
    userId: row.user_id,
    basename: row.basename,
    bytes: row.bytes,
    contentType: row.content_type,
    createdAt: row.created_at,
    committed: row.committed,
  };
}

function rowFromSwept(object: SweptMediaObject): MediaObjectRow {
  return {
    user_id: object.userId,
    basename: object.basename,
    bytes: object.bytes,
    content_type: object.contentType,
    created_at: object.createdAt,
    committed: object.committed,
  };
}

export class TursoMediaObjectRepository implements MediaObjectRepository {
  private readonly db: Db;

  constructor(db: Db) {
    this.db = db;
  }

  async mediaUsage(userId: string): Promise<MediaUsage> {
    const row = await this.db.first<{ bytes: number; objects: number }>(
      `SELECT COALESCE(SUM(bytes), 0) AS bytes, COUNT(*) AS objects
         FROM media_objects WHERE user_id = ?`,
      [userId],
    );
    return { bytes: row?.bytes ?? 0, objects: row?.objects ?? 0 };
  }

  async upsertMediaObject(
    userId: string,
    object: MediaObjectInput,
  ): Promise<void> {
    await this.db.exec(
      `INSERT INTO media_objects (user_id, basename, bytes, content_type)
         VALUES (?, ?, ?, ?)
         ON CONFLICT (user_id, basename) DO UPDATE SET
           bytes = excluded.bytes,
           content_type = excluded.content_type,
           committed = 1`,
      [userId, object.basename, object.bytes, object.contentType],
    );
  }

  async listExistingMediaBasenames(
    userId: string,
    basenames: string[],
  ): Promise<Set<string>> {
    if (basenames.length === 0) {
      return new Set();
    }

    const result = await this.db.query<{ basename: string }>(
      `SELECT basename FROM media_objects
         WHERE user_id = ? AND committed = 1 AND basename IN (${placeholders(basenames)})`,
      [userId, ...basenames],
    );
    return new Set(result.map(row => row.basename));
  }

  async hasMediaObject(userId: string, basename: string): Promise<boolean> {
    const row = await this.db.first<{ found: number }>(
      'SELECT 1 AS found FROM media_objects WHERE user_id = ? AND basename = ?',
      [userId, basename],
    );
    return row !== null;
  }

  async reserveMediaObject(
    userId: string,
    object: MediaObjectInput,
    quota: MediaQuota,
  ): Promise<boolean> {
    const row =
      (
        await this.db.exec<{ basename: string }>(
          `INSERT INTO media_objects (user_id, basename, bytes, content_type, committed)
         SELECT ?1, ?2, ?3, ?4, 0
         WHERE (SELECT COUNT(*) FROM media_objects WHERE user_id = ?1) < ?5
           AND (SELECT COALESCE(SUM(bytes), 0) FROM media_objects WHERE user_id = ?1) + ?3 <= ?6
         ON CONFLICT (user_id, basename) DO NOTHING
         RETURNING basename`,
          [
            userId,
            object.basename,
            object.bytes,
            object.contentType,
            quota.maxObjects,
            quota.maxBytes,
          ],
        )
      ).rows[0] ?? null;
    return row !== null;
  }

  async releaseMediaReservation(
    userId: string,
    basename: string,
  ): Promise<void> {
    await this.db.exec(
      `DELETE FROM media_objects
         WHERE user_id = ? AND basename = ? AND committed = 0`,
      [userId, basename],
    );
  }

  async deleteUnreferencedMedia(
    createdBefore: string,
    limit: number,
  ): Promise<SweptMediaObject[]> {
    const { rows } = await this.db.exec<MediaObjectRow>(
      `DELETE FROM media_objects WHERE rowid IN (
           SELECT mo.rowid FROM media_objects mo
           WHERE mo.created_at < ?
             ${MEDIA_UNREFERENCED_SQL}
           LIMIT ?
         )
         RETURNING user_id, basename, bytes, content_type, created_at, committed`,
      [createdBefore, limit],
    );
    return rows.map(sweptFromRow);
  }

  async restoreMediaObjects(objects: SweptMediaObject[]): Promise<void> {
    await this.db.batch(
      objects.map(rowFromSwept).map(row => ({
        sql: `INSERT INTO media_objects (user_id, basename, bytes, content_type, created_at, committed)
             VALUES (?, ?, ?, ?, ?, ?)
             ON CONFLICT (user_id, basename) DO NOTHING`,
        args: [
          row.user_id,
          row.basename,
          row.bytes,
          row.content_type,
          row.created_at,
          row.committed,
        ],
      })),
    );
  }

  async listOrphanedMediaBasenames(
    userId: string,
    candidates: string[],
  ): Promise<string[]> {
    if (candidates.length === 0) {
      return [];
    }

    const candidatePlaceholders = numberedPlaceholders(candidates, 2);
    const result = await this.db.query<{ basename: string }>(
      mediaTables
        .map(
          table => `SELECT basename FROM ${table}
         WHERE user_id = ?1 AND deleted_at IS NULL
           AND basename IN (${candidatePlaceholders})`,
        )
        .join(' UNION '),
      [userId, ...candidates],
    );

    const stillUsed = new Set(result.map(row => row.basename));
    return candidates.filter(basename => !stillUsed.has(basename));
  }

  async deleteMediaObjects(userId: string, basenames: string[]): Promise<void> {
    if (basenames.length === 0) {
      return;
    }

    await this.db.exec(
      `DELETE FROM media_objects
         WHERE user_id = ? AND basename IN (${placeholders(basenames)})`,
      [userId, ...basenames],
    );
  }
}
