/**
 * Accesso al database SQLite (SPEC.md §5.1 e §5.4).
 *
 * Il resto dell'app usa solo l'interfaccia `Db` definita qui, non expo-sqlite direttamente:
 * così gli stessi repository girano sul telefono (expo-sqlite) e nei test sul PC (node:sqlite).
 */
import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';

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

/**
 * Da eseguire per prima su ogni connessione: se il database è occupato (widget, lavoro ad app
 * chiusa, un altro avvio), SQLite aspetta fino a 5 secondi invece di dare subito «database is locked».
 */
export const WAIT_IF_BUSY = 'PRAGMA busy_timeout = 5000;';

function wrap(
  target: Pick<SQLiteDatabase, 'execAsync' | 'runAsync' | 'getFirstAsync' | 'getAllAsync'>,
): Omit<Db, 'transaction'> {
  return {
    execAsync: (sql) => target.execAsync(sql),
    runAsync: async (sql, params = []) => {
      const result = await target.runAsync(sql, params);
      return { changes: result.changes };
    },
    getFirstAsync: <T,>(sql: string, params: BindValue[] = []) => target.getFirstAsync<T>(sql, params),
    getAllAsync: <T,>(sql: string, params: BindValue[] = []) => target.getAllAsync<T>(sql, params),
  };
}

/** Adatta un database expo-sqlite all'interfaccia `Db`. */
export function wrapExpoDatabase(database: SQLiteDatabase): Db {
  return {
    ...wrap(database),
    // Transazione esclusiva, su una connessione sua: nessun'altra scrittura può infilarsi a metà.
    // Come withExclusiveTransactionAsync di expo-sqlite, ma con le chiavi esterne attive:
    // una connessione nuova le ha spente, e dopo BEGIN non si possono più accendere.
    // Senza, le cancellazioni a cascata (veicolo → interventi, km, piani, scadenze) non avverrebbero.
    transaction: async (task) => {
      const slash = database.databasePath.lastIndexOf('/');
      const connection = await openDatabaseAsync(
        database.databasePath.slice(slash + 1),
        { ...database.options, useNewConnection: true },
        database.databasePath.slice(0, slash),
      );
      try {
        await connection.execAsync(WAIT_IF_BUSY);
        await connection.execAsync('PRAGMA foreign_keys = ON;');
        // IMMEDIATE: prenota la scrittura da subito. Con BEGIN semplice, una transazione che prima
        // legge e poi scrive può fallire senza aspettare, se intanto ha scritto qualcun altro.
        await connection.execAsync('BEGIN IMMEDIATE');
        const tx: Db = {
          ...wrap(connection),
          transaction: () => Promise.reject(new Error('Transazioni annidate non supportate')),
        };
        try {
          await task(tx);
          await connection.execAsync('COMMIT');
        } catch (error) {
          try {
            await connection.execAsync('ROLLBACK');
          } catch {
            // SQLite potrebbe aver già annullato da solo: conta l'errore originale.
          }
          throw error;
        }
      } finally {
        await connection.closeAsync();
      }
    },
  };
}

/**
 * Un database vuoto che vive solo in memoria, per i dati di esempio del tutorial (P85): niente file,
 * chiudendolo sparisce. Un database in memoria esiste solo nella sua connessione, quindi le
 * transazioni stanno su quella: va riempito da un solo punto, una scrittura alla volta.
 */
export async function openMemoryDatabase(): Promise<{ db: Db; close: () => Promise<void> }> {
  const connection = await openDatabaseAsync(':memory:', { useNewConnection: true });
  const db: Db = {
    ...wrap(connection),
    transaction: async (task) => {
      await connection.execAsync('BEGIN');
      try {
        await task(db);
        await connection.execAsync('COMMIT');
      } catch (error) {
        await connection.execAsync('ROLLBACK').catch(() => undefined);
        throw error;
      }
    },
  };
  return { db, close: () => connection.closeAsync() };
}

/** Versione attuale della struttura del database. */
export async function getSchemaVersion(db: Db): Promise<number> {
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  return row?.user_version ?? 0;
}

/**
 * Applica in ordine le migrazioni mancanti, ognuna nella sua transazione.
 * Attenzione: le transazioni hanno le chiavi esterne attive. Una migrazione futura che ricrea
 * una tabella (crea la nuova, copia, DROP della vecchia) cancellerebbe a cascata le righe collegate:
 * in quel caso va eseguita con le chiavi esterne spente (procedura "12 passi" di SQLite).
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
      // Un altro avvio può averla già applicata mentre questo aspettava il suo turno.
      if ((await getSchemaVersion(tx)) >= migration.version) return;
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
  await db.execAsync(WAIT_IF_BUSY);
  await db.execAsync('PRAGMA foreign_keys = ON;');
  await db.execAsync('PRAGMA journal_mode = WAL;');
  await runMigrations(db, MIGRATIONS, beforeMigrate);
}
