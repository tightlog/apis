import type { Db, Statement } from '@tightlog/worker-utils/sql';
import type { KeyEscrowRepository } from './interfaces/key-escrow-repository';

function setKeyEscrow(userId: string, ciphertext: string | null): Statement {
  return {
    sql: `UPDATE users SET
           key_escrow = ?,
           key_escrow_updated_at = CASE WHEN ? IS NULL THEN NULL ELSE strftime('%Y-%m-%dT%H:%M:%fZ', 'now') END
         WHERE id = ?`,
    args: [ciphertext, ciphertext, userId],
  };
}

export class TursoKeyEscrowRepository implements KeyEscrowRepository {
  private readonly db: Db;

  constructor(db: Db) {
    this.db = db;
  }

  async setKeyEscrow(userId: string, ciphertext: string | null): Promise<void> {
    const statement = setKeyEscrow(userId, ciphertext);
    await this.db.exec(statement.sql, statement.args);
  }
}
