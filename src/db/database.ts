/**
 * Accesso al database SQLite (SPEC.md §5.1 e §5.4).
 *
 * Il resto dell'app usa solo l'interfaccia `Db` definita qui, non expo-sqlite direttamente:
 * così gli stessi repository girano sul telefono (expo-sqlite) e nei test sul PC (node:sqlite).
 */
import type { SQLiteDatabase } from 'expo-sqlite';

import { MIGRATIONS, type Migration } from './migrations';

export type BindValue = string | number | null;

export interface Db {
  execAsync(sql: string): Promise<void>;
  runAsync(sql: string, params?: BindValue[]): Promise<{ changes: number }>;
  getFirstAsync<T>(sql: string, params?: BindValue[]): Promise<T | null>;
  getAllAsync<T>(sql: string, params?: BindValue[]): Promise<T[]>;
  /** Esegue tutto dentro una transazione: o va a buon fine tutto, o non cambia niente. */
  transaction(task: (tx: Db) => Promise<void>): Promise<void>;
}

export const DATABASE_NAME = 'garage.db';

/** Adatta un database expo-sqlite all'interfaccia `Db`. */
export function wrapExpoDatabase(database: SQLiteDatabase): Db {
  const wrap = (target: Pick<SQLiteDatabase, 'execAsync' | 'runAsync' | 'getFirstAsync' | 'getAllAsync'>): Omit<Db, 'transaction'> => ({
    execAsync: (sql) => target.execAsync(sql),
    runAsync: async (sql, params = []) => {
      const result = await target.runAsync(sql, params);
      return { changes: result.changes };
    },
    getFirstAsync: <T,>(sql: string, params: BindValue[] = []) => target.getFirstAsync<T>(sql, params),
    getAllAsync: <T,>(sql: string, params: BindValue[] = []) => target.getAllAsync<T>(sql, params),
  });

  return {
    ...wrap(database),
    // Transazione esclusiva: nessun'altra scrittura può infilarsi a metà.
    transaction: (task) =>
      database.withExclusiveTransactionAsync(async (txn) => {
        const tx: Db = {
          ...wrap(txn),
          transaction: () => Promise.reject(new Error('Transazioni annidate non supportate')),
        };
        await task(tx);
      }),
  };
}

/** Versione attuale della struttura del database. */
export async function getSchemaVersion(db: Db): Promise<number> {
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  return row?.user_version ?? 0;
}

/**
 * Applica in ordine le migrazioni mancanti, ognuna nella sua transazione.
 * @param beforeMigrate chiamata prima di migrare un database che contiene già dati
 *        (versione > 0): l'app ne fa una copia di sicurezza.
 */
export async function runMigrations(
  db: Db,
  migrations: readonly Migration[] = MIGRATIONS,
  beforeMigrate?: (fromVersion: number) => Promise<void>,
): Promise<{ from: number; to: number }> {
  const from = await getSchemaVersion(db);
  const latest = migrations.reduce((max, m) => Math.max(max, m.version), 0);

  if (from > latest) {
    throw new Error(
      `I dati sono stati creati da una versione più nuova dell'app (struttura ${from}, questa app arriva a ${latest}). Aggiorna l'app.`,
    );
  }

  const pending = [...migrations].filter((m) => m.version > from).sort((a, b) => a.version - b.version);
  if (pending.length === 0) return { from, to: from };

  if (from > 0 && beforeMigrate) await beforeMigrate(from);

  for (const migration of pending) {
    await db.transaction(async (tx) => {
      await tx.execAsync(migration.sql);
      await tx.execAsync(`PRAGMA user_version = ${migration.version}`);
    });
  }
  return { from, to: latest };
}

/**
 * Prepara il database a ogni apertura.
 * PRAGMA foreign_keys vale solo per la connessione corrente: va attivato ogni volta,
 * altrimenti le cancellazioni a cascata (es. veicolo → letture km) non funzionano.
 */
export async function prepareDatabase(db: Db, beforeMigrate?: (fromVersion: number) => Promise<void>): Promise<void> {
  await db.execAsync('PRAGMA foreign_keys = ON;');
  await db.execAsync('PRAGMA journal_mode = WAL;');
  await runMigrations(db, MIGRATIONS, beforeMigrate);
}
