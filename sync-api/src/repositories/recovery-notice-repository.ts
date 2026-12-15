import { placeholders } from '@tightlog/worker-utils/sql';
import type { Db, Statement } from '@tightlog/worker-utils/sql';
import { USER_ID_BY_KEY_HASH } from '../database/user-id-by-key-hash';
import { isRecoveryNoticeKind } from '../http';
import type { RecoveryNotice } from '../http';
import type { RecoveryNoticeRepository } from './interfaces/recovery-notice-repository';

const NOTICE_FOR_KEY_HASH = `(key_hash = ? OR (key_hash IS NULL AND user_id = ${USER_ID_BY_KEY_HASH}))`;

const MAX_ACK_IDS = 200;

interface RecoveryNoticeRow {
  id: string;
  kind: string;
  created_at: string;
}

function markRecoveryNoticesRead(keyHash: string, allIds: string[]): Statement {
  const ids = allIds.slice(0, MAX_ACK_IDS);
  return {
    sql: `UPDATE recovery_notices SET read_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
         WHERE ${NOTICE_FOR_KEY_HASH} AND id IN (${placeholders(ids)})`,
    args: [keyHash, keyHash, ...ids],
  };
}

export class TursoRecoveryNoticeRepository implements RecoveryNoticeRepository {
  private readonly db: Db;

  constructor(db: Db) {
    this.db = db;
  }

  async listUnreadRecoveryNotices(keyHash: string): Promise<RecoveryNotice[]> {
    const result = await this.db.query<RecoveryNoticeRow>(
      `SELECT id, kind, created_at FROM recovery_notices
         WHERE ${NOTICE_FOR_KEY_HASH} AND read_at IS NULL
         ORDER BY created_at ASC`,
      [keyHash, keyHash],
    );
    return result.flatMap(({ id, kind, created_at }) =>
      isRecoveryNoticeKind(kind) ? [{ id, kind, createdAt: created_at }] : [],
    );
  }

  async markRecoveryNoticesRead(
    keyHash: string,
    allIds: string[],
  ): Promise<void> {
    const statement = markRecoveryNoticesRead(keyHash, allIds);
    await this.db.exec(statement.sql, statement.args);
  }
}
