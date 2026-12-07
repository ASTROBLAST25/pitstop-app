/**
 * Solo per i test sul PC: un database SQLite in memoria (node:sqlite di Node.js)
 * con la stessa interfaccia `Db` usata dall'app sul telefono.
 */
import { DatabaseSync } from 'node:sqlite';

import type { BindValue, Db } from '@/db/database';

export function createTestDb(): Db {
  const raw = new DatabaseSync(':memory:');
  let inTransaction = false;

  const db: Db = {
    async execAsync(sql) {
      raw.exec(sql);
    },
    async runAsync(sql, params: BindValue[] = []) {
      const result = raw.prepare(sql).run(...params);
      return { changes: Number(result.changes) };
    },
    async getFirstAsync<T>(sql: string, params: BindValue[] = []) {
      const row = raw.prepare(sql).get(...params);
      return (row ? { ...row } : null) as T | null;
    },
    async getAllAsync<T>(sql: string, params: BindValue[] = []) {
      return raw.prepare(sql).all(...params).map((row) => ({ ...row })) as T[];
    },
    async transaction(task) {
      if (inTransaction) throw new Error('Transazioni annidate non supportate');
      inTransaction = true;
      raw.exec('BEGIN');
      try {
        await task(db);
        raw.exec('COMMIT');
      } catch (error) {
        raw.exec('ROLLBACK');
        throw error;
      } finally {
        inTransaction = false;
      }
    },
  };
  return db;
}
