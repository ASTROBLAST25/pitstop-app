/**
 * «database is locked»: se il database è occupato da un'altra connessione, l'app aspetta.
 * Qui expo-sqlite è sostituito da node:sqlite su un file vero, perché un database in memoria non
 * può essere occupato da altri. Chi lo occupa sta in un altro thread: node:sqlite aspetta bloccando.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Worker } from 'node:worker_threads';

import type { SQLiteDatabase } from 'expo-sqlite';

import { getSchemaVersion, prepareDatabase, runMigrations, wrapExpoDatabase, type BindValue } from '@/db/database';
import type { Migration } from '@/db/migrations';

function mockOpen(path: string) {
  const raw = new DatabaseSync(path, { timeout: 0 }); // come expo-sqlite: nessuna attesa
  return {
    databasePath: path,
    options: {},
    execAsync: async (sql: string) => raw.exec(sql),
    runAsync: async (sql: string, params: BindValue[]) => ({ changes: Number(raw.prepare(sql).run(...params).changes) }),
    getFirstAsync: async (sql: string, params: BindValue[]) => raw.prepare(sql).get(...params) ?? null,
    getAllAsync: async (sql: string, params: BindValue[]) => raw.prepare(sql).all(...params),
    closeAsync: async () => raw.close(),
  };
}

jest.mock('expo-sqlite', () => ({
  openDatabaseAsync: async (name: string, _options: unknown, directory: string) => mockOpen(`${directory}/${name}`),
}));

const open = (path: string) => mockOpen(path) as unknown as SQLiteDatabase;

/** Occupa il database in scrittura per `ms`; si risolve quando lo ha occupato. */
function occupy(path: string, ms: number): Promise<{ done: Promise<unknown> }> {
  const worker = new Worker(
    `const { DatabaseSync } = require('node:sqlite');
     const { parentPort, workerData } = require('node:worker_threads');
     const db = new DatabaseSync(workerData.path);
     db.exec('BEGIN IMMEDIATE');
     parentPort.postMessage('occupato');
     Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, workerData.ms);
     db.exec('COMMIT'); db.close();`,
    { eval: true, workerData: { path, ms } },
  );
  const done = new Promise((resolve) => worker.once('exit', resolve));
  return new Promise((resolve, reject) => {
    worker.once('error', reject);
    worker.once('message', () => resolve({ done }));
  });
}

let folder: string;
let path: string;

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'pitstop-'));
  path = `${folder.replaceAll('\\', '/')}/garage.db`;
});
afterEach(() => rmSync(folder, { recursive: true, force: true }));

test('senza attesa il database occupato dà «database is locked» (il difetto di prima)', async () => {
  const database = open(path);
  await database.execAsync('PRAGMA journal_mode = WAL; CREATE TABLE t (x)');
  const { done } = await occupy(path, 200);
  await expect(database.execAsync('DELETE FROM t')).rejects.toThrow('database is locked');
  await done;
  await database.closeAsync();
});

test('apertura e salvataggio aspettano che il database si liberi', async () => {
  const database = open(path);
  const db = wrapExpoDatabase(database);
  await prepareDatabase(db);

  const reopened = open(path);
  const first = await occupy(path, 300);
  await prepareDatabase(wrapExpoDatabase(reopened));
  await reopened.runAsync("DELETE FROM settings WHERE key = 'niente'", []);
  await first.done;

  const second = await occupy(path, 300);
  await db.transaction(async (tx) => {
    await tx.runAsync("INSERT INTO settings (key, value, updated_at) VALUES ('prova', '1', '2026-12-27')");
  });
  await second.done;
  expect(await db.getFirstAsync("SELECT value FROM settings WHERE key = 'prova'")).toEqual({ value: '1' });

  await reopened.closeAsync();
  await database.closeAsync();
});

test('una transazione che legge e poi scrive ha già il database prenotato', async () => {
  const database = open(path);
  const db = wrapExpoDatabase(database);
  await db.execAsync('PRAGMA journal_mode = WAL; CREATE TABLE t (x)');
  const other = open(path);
  await db.transaction(async (tx) => {
    await tx.getAllAsync('SELECT * FROM t');
    await expect(other.execAsync('INSERT INTO t VALUES (1)')).rejects.toThrow('database is locked');
    await tx.runAsync('INSERT INTO t VALUES (2)');
  });
  expect(await db.getAllAsync('SELECT x FROM t')).toEqual([{ x: 2 }]);
  await other.closeAsync();
  await database.closeAsync();
});

test('due avvii insieme applicano ogni migrazione una volta sola', async () => {
  const migrations: Migration[] = [{ version: 1, name: 'prova', sql: 'CREATE TABLE t (x); INSERT INTO t VALUES (1);' }];
  const a = open(path);
  const b = open(path);
  const dbA = wrapExpoDatabase(a);
  const dbB = wrapExpoDatabase(b);
  await dbA.execAsync('PRAGMA journal_mode = WAL;');
  // B ha già letto la versione vecchia quando A finisce di migrare.
  const slowB = {
    ...dbB,
    transaction: async (task: Parameters<typeof dbB.transaction>[0]) => {
      await runMigrations(dbA, migrations);
      await dbB.transaction(task);
    },
  };
  await runMigrations(slowB, migrations);
  expect(await getSchemaVersion(dbB)).toBe(1);
  expect(await dbB.getAllAsync('SELECT x FROM t')).toEqual([{ x: 1 }]);
  await b.closeAsync();
  await a.closeAsync();
});
