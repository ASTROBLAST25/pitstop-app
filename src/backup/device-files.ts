/**
 * Backup e ripristino sui file del telefono (SPEC.md §9.1, §9.2, §5.1).
 *
 * Cartelle nello spazio privato dell'app:
 * - allegati/: le foto. Durante un ripristino le nuove foto vanno in allegati-nuovi/ e solo alla
 *   fine prendono il posto delle vecchie;
 * - backup-locali/: copie di sicurezza fatte prima di ogni ripristino (le ultime 3);
 * - cache/backup/: gli ZIP da condividere o caricare su Drive, cancellati dopo l'uso.
 *
 * Ripristino interrotto (app chiusa a metà, batteria scarica): prima di toccare i dati si scrive
 * il segnaposto "ripristino-in-corso.json" con il nome della copia di sicurezza. Se all'avvio
 * c'è ancora, l'app rimette la copia di sicurezza (recoverInterruptedRestore).
 */
import Constants from 'expo-constants';
import { Directory, File, FileMode, Paths } from 'expo-file-system';
import { deleteDatabaseAsync, openDatabaseAsync } from 'expo-sqlite';

import { getSchemaVersion, wrapExpoDatabase, type Db } from '@/db/database';
import { nowTimestamp } from '@/domain/clock';
import { PHOTO_DIR_NAME } from '@/storage/photos';

import { openBackupArchive, writeBackupArchive, type OpenedBackup, type PhotoInput } from './archive';
import {
  BackupError,
  buildManifest,
  describeBackup,
  exportData,
  isSafePhotoName,
  photoFileNames,
  replaceAllData,
  type BackupData,
  type BackupManifest,
  type ScratchDb,
} from './data';
import { copyStoredEntry, type ByteSink, type ByteSource } from './zip';

const NEW_PHOTO_DIR = 'allegati-nuovi';
const OLD_PHOTO_DIR = 'allegati-vecchi';
const SAFETY_DIR = 'backup-locali';
const KEEP_SAFETY_COPIES = 3;
const MARKER_NAME = 'ripristino-in-corso.json';
const SCRATCH_DB_NAME = 'ripristino-appoggio.db';
const CACHE_DIR = 'backup';

// ---------------------------------------------------------------- file come sorgenti e destinazioni

type Closable = { close(): void };

function fileSource(file: File): ByteSource & Closable {
  const handle = file.open(FileMode.ReadOnly);
  const size = handle.size ?? 0;
  return {
    size,
    read(offset, length) {
      handle.offset = offset;
      return handle.readBytesSync(length);
    },
    close: () => handle.close(),
  };
}

function fileSink(file: File): ByteSink & Closable {
  if (file.exists) file.delete();
  file.create({ intermediates: true });
  const handle = file.open(FileMode.ReadWrite);
  return {
    write: (bytes) => handle.writeBytesSync(bytes),
    close: () => handle.close(),
  };
}

function dir(...parts: string[]): Directory {
  return new Directory(Paths.document, ...parts);
}

function safeDelete(item: File | Directory): void {
  try {
    if (item.exists) item.delete();
  } catch {
    // al massimo resta un file in più: nessun effetto sui dati
  }
}

/** Lascia respirare l'interfaccia tra un pezzo di lavoro e l'altro. */
const pause = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

// ---------------------------------------------------------------- creazione

/** "pitstop-backup-20261207-1830.zip" (ora locale). */
export function backupFileName(date: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `pitstop-backup-${date.getFullYear()}${p(date.getMonth() + 1)}${p(date.getDate())}-${p(date.getHours())}${p(date.getMinutes())}.zip`;
}

function appVersion(): string {
  return Constants.expoConfig?.version ?? '';
}

/** Scrive lo ZIP del backup dei dati attuali in `destination`. Se fallisce, non resta nessun file a metà. */
export async function writeBackupFile(db: Db, destination: File): Promise<BackupManifest> {
  const data = await exportData(db);
  const schemaVersion = await getSchemaVersion(db);
  const photosDir = dir(PHOTO_DIR_NAME);
  // Foto elencate ma mancanti sul telefono: si salta il file, il ripristino mostrerà "foto non disponibile".
  const present = photoFileNames(data).filter((name) => isSafePhotoName(name) && new File(photosDir, name).exists);
  const manifest = buildManifest(data, schemaVersion, appVersion(), nowTimestamp(), present.length);

  const sink = fileSink(destination);
  try {
    await pause();
    await writeBackupArchive(sink, manifest, data, photoInputs(photosDir, present), pause);
  } catch (error) {
    sink.close();
    safeDelete(destination);
    throw error;
  }
  sink.close();
  return manifest;
}

/** Le foto, aperte una alla volta mentre lo ZIP le legge. */
function* photoInputs(photosDir: Directory, names: readonly string[]): Generator<PhotoInput> {
  for (const name of names) {
    const file = new File(photosDir, name);
    // Cancellata mentre il backup lavorava (l'app resta usabile): si salta, come una foto mancante.
    if (!file.exists) continue;
    const source = fileSource(file);
    try {
      yield { fileName: name, source };
    } finally {
      source.close();
    }
  }
}

/** Crea lo ZIP nella cache, pronto da condividere o caricare. Cancella gli ZIP vecchi rimasti. */
export async function createCacheBackup(db: Db): Promise<{ file: File; manifest: BackupManifest }> {
  const cache = new Directory(Paths.cache, CACHE_DIR);
  safeDelete(cache);
  cache.create({ intermediates: true, idempotent: true });
  const file = new File(cache, backupFileName(new Date()));
  const manifest = await writeBackupFile(db, file);
  return { file, manifest };
}

/** Cancella gli ZIP temporanei nella cache. */
export function clearCacheBackups(): void {
  safeDelete(new Directory(Paths.cache, CACHE_DIR));
}

// ---------------------------------------------------------------- copie di sicurezza

async function createSafetyCopy(db: Db): Promise<File> {
  const safety = dir(SAFETY_DIR);
  safety.create({ intermediates: true, idempotent: true });
  const now = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  const name = `sicurezza-${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}-${p(now.getHours())}${p(now.getMinutes())}${p(now.getSeconds())}.zip`;
  const file = new File(safety, name);
  await writeBackupFile(db, file);
  // Si tengono le ultime 3 (i nomi contengono data e ora: l'ordine alfabetico è quello cronologico).
  const copies = safety
    .list()
    .filter((item): item is File => item instanceof File && item.name.startsWith('sicurezza-'))
    .sort((a, b) => (a.name < b.name ? 1 : -1));
  for (const old of copies.slice(KEEP_SAFETY_COPIES)) safeDelete(old);
  return file;
}

// ---------------------------------------------------------------- ripristino

/** Backup scelto, controllato e pronto: serve per chiedere conferma all'utente. */
export interface PreparedRestore {
  manifest: BackupManifest;
  /** "Backup del 01/12/2026 18:30: 2 veicoli, 45 interventi, 30 foto." */
  summary: string;
  /** Chiude il file (da chiamare anche se l'utente annulla). */
  close(): void;
}

interface PreparedInternal extends PreparedRestore {
  opened: OpenedBackup;
  source: ByteSource & Closable;
  data: BackupData;
}

/**
 * Apre un file di backup e lo controlla tutto (ZIP, manifest, versione, dati) senza toccare
 * i dati attuali. Lancia BackupError con un messaggio per l'utente se qualcosa non va.
 */
export function prepareRestore(file: File): PreparedRestore {
  let source: (ByteSource & Closable) | null = null;
  try {
    source = fileSource(file);
    const opened = openBackupArchive(source);
    const data = opened.readData();
    const prepared: PreparedInternal = {
      manifest: opened.manifest,
      summary: describeBackup(opened.manifest),
      opened,
      source,
      data,
      close: () => source?.close(),
    };
    return prepared;
  } catch (error) {
    source?.close();
    if (error instanceof BackupError) throw error;
    throw new BackupError('Impossibile leggere il file scelto.');
  }
}

async function openScratch(): Promise<ScratchDb> {
  await deleteDatabaseAsync(SCRATCH_DB_NAME).catch(() => undefined);
  const database = await openDatabaseAsync(SCRATCH_DB_NAME);
  return {
    db: wrapExpoDatabase(database),
    close: async () => {
      await database.closeAsync();
      await deleteDatabaseAsync(SCRATCH_DB_NAME).catch(() => undefined);
    },
  };
}

/** Estrae le foto in allegati-nuovi/, sostituisce i dati e poi le foto. */
async function applyBackup(db: Db, prepared: PreparedInternal): Promise<void> {
  const incoming = dir(NEW_PHOTO_DIR);
  safeDelete(incoming);
  incoming.create({ intermediates: true });
  for (const name of photoFileNames(prepared.data)) {
    const entry = prepared.opened.photos.get(name);
    if (!entry) continue; // foto mancante nello ZIP: l'intervento mostrerà "foto non disponibile"
    const sink = fileSink(new File(incoming, name));
    try {
      copyStoredEntry(prepared.source, entry, sink);
    } finally {
      sink.close();
    }
    await pause();
  }

  await replaceAllData(db, prepared.data, prepared.manifest, openScratch);

  // Scambio delle cartelle delle foto.
  const current = dir(PHOTO_DIR_NAME);
  const old = dir(OLD_PHOTO_DIR);
  safeDelete(old);
  if (current.exists) current.rename(OLD_PHOTO_DIR);
  incoming.rename(PHOTO_DIR_NAME);
  safeDelete(dir(OLD_PHOTO_DIR));
}

function markerFile(): File {
  return new File(Paths.document, MARKER_NAME);
}

/** true se un ripristino è a metà (il lavoro ad app chiusa, v1.5 P75, allora non fa niente). */
export function restoreMarkerExists(): boolean {
  try {
    return markerFile().exists;
  } catch {
    return false;
  }
}

/** Esito di un ripristino non riuscito: i dati di prima sono stati rimessi? */
export class RestoreFailedError extends Error {
  constructor(
    message: string,
    readonly dataRestored: boolean,
  ) {
    super(message);
  }
}

/**
 * Ripristino completo (SPEC.md §9.2, punti 4–5): copia di sicurezza, segnaposto, sostituzione.
 * Se qualcosa va storto, rimette la copia di sicurezza.
 */
export async function performRestore(db: Db, prepared: PreparedRestore): Promise<void> {
  const internal = prepared as PreparedInternal;
  let safety: File;
  try {
    safety = await createSafetyCopy(db);
  } catch {
    throw new RestoreFailedError(
      'Non è stato possibile salvare la copia di sicurezza (memoria piena?). I dati attuali non sono stati toccati.',
      true,
    );
  }
  const marker = writeMarker(safety);

  try {
    await applyBackup(db, internal);
  } catch (error) {
    const back = await restoreSafetyCopy(db, safety);
    if (back) safeDelete(marker);
    const reason = error instanceof BackupError ? `${error.message} ` : '';
    throw new RestoreFailedError(
      back
        ? `${reason}Ripristino non riuscito: sono stati rimessi i dati di prima.`
        : `${reason}Ripristino non riuscito. Chiudi e riapri l'app: proverà a rimettere i dati di prima.`,
      back,
    );
  } finally {
    internal.close();
  }
  safeDelete(marker);
}

function writeMarker(safety: File): File {
  const marker = markerFile();
  marker.writeSync(JSON.stringify({ safetyCopy: safety.name, startedAt: nowTimestamp() }));
  return marker;
}

/**
 * Solo strumenti sviluppatore (M-09): fa come un ripristino interrotto a metà.
 * Copia di sicurezza e segnaposto, poi cancella i veicoli. Al riavvio l'app deve rimettere tutto.
 */
export async function simulateInterruptedRestore(db: Db): Promise<void> {
  const safety = await createSafetyCopy(db);
  writeMarker(safety);
  await db.runAsync('DELETE FROM vehicles');
}

async function restoreSafetyCopy(db: Db, safety: File): Promise<boolean> {
  try {
    const prepared = prepareRestore(safety) as PreparedInternal;
    try {
      await applyBackup(db, prepared);
    } finally {
      prepared.close();
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * All'avvio, prima di tutto il resto: se un ripristino si era interrotto, rimette la copia di
 * sicurezza. Restituisce un messaggio da mostrare all'utente, o null se non c'era niente da fare.
 */
export async function recoverInterruptedRestore(db: Db): Promise<string | null> {
  const marker = markerFile();
  if (!marker.exists) return null;
  let safetyName: string | null = null;
  try {
    const parsed = JSON.parse(marker.textSync()) as { safetyCopy?: unknown };
    safetyName = typeof parsed.safetyCopy === 'string' ? parsed.safetyCopy : null;
  } catch {
    safetyName = null;
  }
  const safety = safetyName ? new File(dir(SAFETY_DIR), safetyName) : null;
  if (safety?.exists && (await restoreSafetyCopy(db, safety))) {
    safeDelete(marker);
    safeDelete(dir(NEW_PHOTO_DIR));
    return 'Un ripristino si era interrotto: sono stati rimessi i dati che c\'erano prima.';
  }
  safeDelete(marker);
  return 'Un ripristino si era interrotto e non è stato possibile rimettere i dati di prima. Controlla i tuoi dati.';
}
