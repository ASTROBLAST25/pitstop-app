/**
 * Dati di un backup: cosa si salva del database e come lo si rimette (SPEC.md §9.1, §9.2).
 *
 * - manifest.json: identifica il backup (app, formato, struttura del database, data, conteggi).
 * - data.json: tutte le tabelle, impostazioni comprese, tranne quelle "di questo telefono"
 *   (account Google, stato dei backup…): vedi LOCAL_SETTING_KEYS.
 *
 * Il ripristino sostituisce tutto in UNA transazione: o riesce tutto, o il database resta com'era.
 * Un backup con una struttura più vecchia passa prima da un database di appoggio, dove le
 * migrazioni lo portano alla struttura attuale (CA-24).
 */
import { formatDate } from '@/domain/format';

import { getSchemaVersion, runMigrations, type BindValue, type Db } from '@/db/database';
import { MIGRATIONS } from '@/db/migrations';
import { LOCAL_SETTING_KEYS } from '@/db/settings';

/** Identificativo scritto in ogni backup: uguale per l'app vera e per quella di prova. */
export const BACKUP_APP_ID = 'it.miogarage.app';
export const BACKUP_FORMAT_VERSION = 1;
export const LATEST_SCHEMA_VERSION = MIGRATIONS.reduce((max, m) => Math.max(max, m.version), 0);

export const MANIFEST_NAME = 'manifest.json';
export const DATA_NAME = 'data.json';
export const PHOTO_PREFIX = 'allegati/';

export interface BackupManifest {
  app: string;
  formatVersion: number;
  schemaVersion: number;
  appVersion: string;
  /** Istante di creazione, ISO 8601 UTC. */
  createdAt: string;
  /** Numero di righe per tabella. */
  counts: Record<string, number>;
  photoCount: number;
}

export type BackupRow = Record<string, BindValue>;

export interface BackupData {
  tables: Record<string, BackupRow[]>;
}

/** Errore con un messaggio già adatto all'utente. */
export class BackupError extends Error {}

// ---------------------------------------------------------------- tabelle

async function listTables(db: Db): Promise<string[]> {
  const rows = await db.getAllAsync<{ name: string }>(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
  );
  return rows.map((r) => r.name);
}

async function listColumns(db: Db, table: string): Promise<Set<string>> {
  const rows = await db.getAllAsync<{ name: string }>(`PRAGMA table_info("${table}")`);
  return new Set(rows.map((r) => r.name));
}

function isLocalSetting(row: BackupRow): boolean {
  return typeof row.key === 'string' && LOCAL_SETTING_KEYS.has(row.key);
}

// ---------------------------------------------------------------- esportazione

/** Legge tutto il database (tranne le impostazioni di questo telefono). */
export async function exportData(db: Db): Promise<BackupData> {
  const tables: Record<string, BackupRow[]> = {};
  for (const table of await listTables(db)) {
    const rows = await db.getAllAsync<BackupRow>(`SELECT * FROM "${table}" ORDER BY rowid`);
    tables[table] = table === 'settings' ? rows.filter((r) => !isLocalSetting(r)) : rows;
  }
  return { tables };
}

export function buildManifest(
  data: BackupData,
  schemaVersion: number,
  appVersion: string,
  createdAt: string,
  photoCount: number,
): BackupManifest {
  const counts: Record<string, number> = {};
  for (const [table, rows] of Object.entries(data.tables)) counts[table] = rows.length;
  return { app: BACKUP_APP_ID, formatVersion: BACKUP_FORMAT_VERSION, schemaVersion, appVersion, createdAt, counts, photoCount };
}

/** Nomi dei file delle foto elencati nel backup: foto degli interventi e, dalla v1.4, delle auto (P62). */
export function photoFileNames(data: BackupData): string[] {
  const attachments = (data.tables.attachments ?? []).map((r) => String(r.file_name));
  // File allegati agli interventi (v1.5, P74): nella stessa cartella, nel backup come le foto.
  const documents = (data.tables.service_documents ?? []).map((r) => String(r.file_name));
  const vehicles = (data.tables.vehicles ?? [])
    .map((r) => r.photo_file)
    .filter((name): name is string => typeof name === 'string' && name !== '');
  return [...attachments, ...documents, ...vehicles];
}

/** Un nome di foto accettabile: niente cartelle né caratteri strani (es. "../"). */
export function isSafePhotoName(name: string): boolean {
  return /^[A-Za-z0-9_-][A-Za-z0-9_.-]{0,99}$/.test(name) && !name.includes('..');
}

// ---------------------------------------------------------------- controllo

const NOT_A_BACKUP = 'Il file non è un backup di PitStop.';

export function parseManifest(text: string): BackupManifest {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new BackupError(NOT_A_BACKUP);
  }
  if (typeof value !== 'object' || value === null) throw new BackupError(NOT_A_BACKUP);
  const m = value as Partial<BackupManifest>;
  if (m.app !== BACKUP_APP_ID) throw new BackupError('Il file è il backup di un\'altra app.');
  if (typeof m.formatVersion !== 'number' || typeof m.schemaVersion !== 'number' || m.schemaVersion < 1) {
    throw new BackupError(NOT_A_BACKUP);
  }
  if (m.formatVersion > BACKUP_FORMAT_VERSION || m.schemaVersion > LATEST_SCHEMA_VERSION) {
    throw new BackupError('Aggiorna l\'app per usare questo backup: è stato creato da una versione più nuova.');
  }
  if (typeof m.createdAt !== 'string' || Number.isNaN(Date.parse(m.createdAt))) throw new BackupError(NOT_A_BACKUP);
  return {
    app: m.app,
    formatVersion: m.formatVersion,
    schemaVersion: m.schemaVersion,
    appVersion: typeof m.appVersion === 'string' ? m.appVersion : '',
    createdAt: m.createdAt,
    counts: typeof m.counts === 'object' && m.counts !== null ? m.counts : {},
    photoCount: typeof m.photoCount === 'number' ? m.photoCount : 0,
  };
}

/** Controlla la forma di data.json (non ancora le colonne: lo fa l'importazione). */
export function parseData(text: string): BackupData {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new BackupError('Il backup è danneggiato: i dati non sono leggibili.');
  }
  const tables = (value as { tables?: unknown } | null)?.tables;
  if (typeof tables !== 'object' || tables === null || Array.isArray(tables)) {
    throw new BackupError('Il backup è danneggiato: i dati non sono leggibili.');
  }
  for (const [table, rows] of Object.entries(tables)) {
    if (!/^[a-z_][a-z0-9_]*$/.test(table) || !Array.isArray(rows)) {
      throw new BackupError('Il backup è danneggiato: i dati non sono leggibili.');
    }
    for (const row of rows) {
      if (typeof row !== 'object' || row === null || Array.isArray(row)) {
        throw new BackupError('Il backup è danneggiato: i dati non sono leggibili.');
      }
      for (const v of Object.values(row)) {
        if (v !== null && typeof v !== 'string' && typeof v !== 'number') {
          throw new BackupError('Il backup è danneggiato: i dati non sono leggibili.');
        }
      }
    }
  }
  const data = { tables: tables as Record<string, BackupRow[]> };
  // Anche i nomi dei file scritti nei dati (foto, file allegati, foto dell'auto) devono essere nomi
  // dell'app, senza cartelle (test di sicurezza del 15/12/2026): l'app li crea sempre così.
  if (!photoFileNames(data).every(isSafePhotoName)) {
    throw new BackupError('Il backup è danneggiato: contiene nomi di file non validi.');
  }
  return data;
}

/** Riepilogo per la conferma: "Backup del 01/12/2026 18:30: 2 veicoli, 45 interventi, 120 rifornimenti, 30 foto". */
export function describeBackup(manifest: BackupManifest): string {
  const created = new Date(manifest.createdAt);
  const hh = String(created.getHours()).padStart(2, '0');
  const mm = String(created.getMinutes()).padStart(2, '0');
  const n = (table: string) => manifest.counts[table] ?? 0;
  const parts = [plural(n('vehicles'), 'veicolo', 'veicoli'), plural(n('service_records'), 'intervento', 'interventi')];
  // I backup fatti prima della fase 6 non hanno rifornimenti: non si scrive "0 rifornimenti".
  if (n('fuel_entries') > 0) parts.push(plural(n('fuel_entries'), 'rifornimento', 'rifornimenti'));
  // photoCount conta tutti i file di allegati/: dalla v1.5 (P74) anche i file allegati, detti a parte.
  const documents = Math.min(n('service_documents'), manifest.photoCount);
  parts.push(plural(manifest.photoCount - documents, 'foto', 'foto'));
  if (documents > 0) parts.push(plural(documents, 'file', 'file'));
  const day = `${created.getFullYear()}-${String(created.getMonth() + 1).padStart(2, '0')}-${String(created.getDate()).padStart(2, '0')}`;
  return `Backup del ${formatDate(day)} ${hh}:${mm}: ${parts.join(', ')}.`;
}

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

// ---------------------------------------------------------------- importazione

/** Database di appoggio per migrare un backup vecchio (sul telefono: un file temporaneo). */
export interface ScratchDb {
  db: Db;
  close(): Promise<void>;
}

async function insertRows(db: Db, table: string, rows: readonly BackupRow[], columns: Set<string>): Promise<void> {
  for (const row of rows) {
    const keys = Object.keys(row);
    for (const key of keys) {
      if (!columns.has(key)) throw new BackupError(`Il backup contiene dati sconosciuti (${table}.${key}).`);
    }
    if (keys.length === 0) continue;
    const names = keys.map((k) => `"${k}"`).join(', ');
    const marks = keys.map(() => '?').join(', ');
    await db.runAsync(`INSERT INTO "${table}" (${names}) VALUES (${marks})`, keys.map((k) => row[k]));
  }
}

/** Porta i dati di un backup vecchio alla struttura attuale, in un database di appoggio. */
async function migrateData(data: BackupData, fromVersion: number, openScratch: () => Promise<ScratchDb>): Promise<BackupData> {
  const scratch = await openScratch();
  try {
    const { db } = scratch;
    await db.execAsync('PRAGMA foreign_keys = ON;');
    await runMigrations(db, MIGRATIONS.filter((m) => m.version <= fromVersion));
    const tables = await listTables(db);
    await db.transaction(async (tx) => {
      await tx.execAsync('PRAGMA defer_foreign_keys = ON;');
      for (const [table, rows] of Object.entries(data.tables)) {
        if (!tables.includes(table)) throw new BackupError(`Il backup contiene dati sconosciuti (${table}).`);
        await insertRows(tx, table, rows, await listColumns(tx, table));
      }
    });
    await runMigrations(db, MIGRATIONS);
    return await exportAll(db);
  } finally {
    await scratch.close();
  }
}

async function exportAll(db: Db): Promise<BackupData> {
  const tables: Record<string, BackupRow[]> = {};
  for (const table of await listTables(db)) {
    tables[table] = await db.getAllAsync<BackupRow>(`SELECT * FROM "${table}" ORDER BY rowid`);
  }
  return { tables };
}

/**
 * Sostituisce tutti i dati con quelli del backup, in una sola transazione.
 * Le impostazioni di questo telefono (LOCAL_SETTING_KEYS) restano quelle di prima.
 */
export async function replaceAllData(
  db: Db,
  data: BackupData,
  manifest: Pick<BackupManifest, 'schemaVersion'>,
  openScratch: () => Promise<ScratchDb>,
): Promise<void> {
  const current = await getSchemaVersion(db);
  if (manifest.schemaVersion > current) {
    throw new BackupError('Aggiorna l\'app per usare questo backup: è stato creato da una versione più nuova.');
  }
  const ready = manifest.schemaVersion < current ? await migrateData(data, manifest.schemaVersion, openScratch) : data;

  const tables = await listTables(db);
  for (const table of Object.keys(ready.tables)) {
    if (!tables.includes(table)) throw new BackupError(`Il backup contiene dati sconosciuti (${table}).`);
  }
  const columns = new Map<string, Set<string>>();
  for (const table of tables) columns.set(table, await listColumns(db, table));

  const localKeys = [...LOCAL_SETTING_KEYS];
  await db.transaction(async (tx) => {
    // I controlli sulle chiavi esterne si fanno alla fine: l'ordine degli inserimenti non conta.
    await tx.execAsync('PRAGMA defer_foreign_keys = ON;');
    for (const table of tables) {
      if (table === 'settings') {
        await tx.runAsync(`DELETE FROM settings WHERE key NOT IN (${localKeys.map(() => '?').join(', ')})`, localKeys);
      } else {
        await tx.runAsync(`DELETE FROM "${table}"`);
      }
    }
    for (const table of tables) {
      const rows = ready.tables[table] ?? [];
      const kept = table === 'settings' ? rows.filter((r) => !isLocalSetting(r)) : rows;
      await insertRows(tx, table, kept, columns.get(table) ?? new Set());
    }
  });
}

// ---------------------------------------------------------------- impronta dei dati

/**
 * "Impronta" dei dati: per ogni tabella, numero di righe e ultima modifica.
 * Se cambia, i dati sono cambiati (serve al backup automatico, SPEC.md §9.4).
 * Le impostazioni non contano: cambiare veicolo selezionato non richiede un backup.
 */
export async function dataFingerprint(db: Db): Promise<string> {
  const parts: string[] = [];
  for (const table of await listTables(db)) {
    if (table === 'settings') continue;
    const hasUpdated = (await listColumns(db, table)).has('updated_at');
    const row = await db.getFirstAsync<{ n: number; last: string | null }>(
      `SELECT COUNT(*) AS n, ${hasUpdated ? 'MAX(updated_at)' : 'NULL'} AS last FROM "${table}"`,
    );
    parts.push(`${table}:${row?.n ?? 0}:${row?.last ?? ''}`);
  }
  return parts.join('|');
}
