/**
 * Operazioni di backup usate dalle schermate (SPEC.md §9): condividere, Drive, automatico, ripristino.
 * Tiene aggiornate le impostazioni (data dell'ultimo backup, stato di Drive) e uno stato
 * "in corso" che le schermate possono mostrare.
 */
import { Directory, File, Paths } from 'expo-file-system';
import * as Network from 'expo-network';
import * as Sharing from 'expo-sharing';
import { useSyncExternalStore } from 'react';

import type { Db } from '@/db/database';
import { deleteSetting, getSetting, setSetting, SETTING_KEYS } from '@/db/settings';
import { now, nowTimestamp } from '@/domain/clock';
import { requestReschedule } from '@/notifications/scheduler';

import { autoBackupDecision, parseBackupFrequency, type BackupFrequency } from './auto';
import { folderLabel } from './folder';
import { BackupError, dataFingerprint } from './data';
import { clearCacheBackups, createCacheBackup, performRestore, prepareRestore, type PreparedRestore } from './device-files';
import {
  connectDrive,
  disconnectDrive,
  downloadBackup,
  DriveError,
  ensureBackupFolder,
  isDriveConfigured,
  listBackups,
  pruneBackups,
  uploadBackup,
  type DriveBackup,
} from './drive';

// ---------------------------------------------------------------- stato "in corso"

export type BackupActivity = null | 'backup' | 'drive' | 'auto' | 'download' | 'restore';

let activity: BackupActivity = null;
const listeners = new Set<() => void>();

function setActivity(value: BackupActivity): void {
  activity = value;
  listeners.forEach((l) => l());
}

/** Operazione di backup in corso (per l'indicatore discreto e per disattivare i pulsanti). */
export function useBackupActivity(): BackupActivity {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => activity,
  );
}

/** Una sola operazione alla volta: un backup automatico non si sovrappone a uno manuale. */
async function exclusive<T>(kind: Exclude<BackupActivity, null>, task: () => Promise<T>): Promise<T> {
  if (activity !== null) throw new BackupError('C\'è già un\'operazione di backup in corso: aspetta che finisca.');
  setActivity(kind);
  try {
    return await task();
  } finally {
    setActivity(null);
  }
}

async function recordBackup(db: Db, kind: 'file' | 'telefono' | 'drive', at: string): Promise<void> {
  await setSetting(db, SETTING_KEYS.lastBackupAt, at);
  await setSetting(db, SETTING_KEYS.lastBackupKind, kind);
  // Il promemoria "Fai un backup" riparte da adesso: va riprogrammato subito.
  await requestReschedule(db).catch(() => undefined);
}

// ---------------------------------------------------------------- backup su file

/**
 * "Crea backup e condividi" (SPEC.md §9.1): ZIP nella cache e menu di condivisione di Android.
 * Non conta come backup fatto (v1.6, scelta dell'utente): il menu si chiude allo stesso modo
 * anche se si annulla, e "Ultimo backup: oggi" farebbe credere di avere una copia che non c'è.
 * Contano solo "Salva sul telefono" e Drive.
 */
export async function shareBackup(db: Db): Promise<void> {
  await exclusive('backup', async () => {
    if (!(await Sharing.isAvailableAsync())) throw new BackupError('La condivisione non è disponibile su questo telefono.');
    const { file } = await createCacheBackup(db);
    // Il file resta nella cache finché non se ne crea un altro: l'app che lo riceve
    // potrebbe leggerlo ancora dopo la chiusura del menu.
    await Sharing.shareAsync(file.uri, { mimeType: 'application/zip', dialogTitle: 'Salva o invia il backup' });
  });
}

// ---------------------------------------------------------------- backup nel telefono

export interface SavedToPhone {
  fileName: string;
  /** "Documents/PitStop" */
  folder: string;
}

/**
 * "Salva sul telefono" (SPEC.md §9.1): il backup va in una cartella scelta dall'utente
 * (es. Documents/PitStop), visibile con l'app dei file del telefono (su Samsung "Archivio").
 * La cartella si sceglie la prima volta o con "Cambia cartella", poi si ricorda.
 * @returns null se l'utente ha chiuso la scelta della cartella senza sceglierne una
 */
export async function saveBackupToPhone(db: Db, chooseFolder: boolean): Promise<SavedToPhone | null> {
  return exclusive('backup', async () => {
    let folder = chooseFolder ? null : await savedBackupFolder(db);
    if (!folder) {
      folder = await pickFolder();
      if (!folder) return null;
      await setSetting(db, SETTING_KEYS.backupFolderUri, folder.uri);
    }
    const { file } = await createCacheBackup(db);
    try {
      await file.copy(folder, { overwrite: true });
    } catch {
      // Cartella spostata, cancellata o permesso tolto: la prossima volta si sceglie di nuovo.
      await deleteSetting(db, SETTING_KEYS.backupFolderUri);
      throw new BackupError(
        'Non riesco a salvare nella cartella scelta: forse è stata spostata o eliminata. Riprova e scegline un\'altra.',
      );
    } finally {
      clearCacheBackups();
    }
    await recordBackup(db, 'telefono', nowTimestamp());
    return { fileName: file.name, folder: folderLabel(folder.uri) };
  });
}

/** La cartella scelta in precedenza, se esiste ancora e l'app può ancora usarla. */
async function savedBackupFolder(db: Db): Promise<Directory | null> {
  const uri = await getSetting<string>(db, SETTING_KEYS.backupFolderUri);
  if (!uri) return null;
  try {
    const folder = new Directory(uri);
    return folder.exists ? folder : null;
  } catch {
    return null;
  }
}

/** Scelta di una cartella del telefono (usata anche dal report PDF). null se l'utente la chiude. */
export async function pickFolder(): Promise<Directory | null> {
  try {
    return await Directory.pickDirectoryAsync();
  } catch (error) {
    const code = (error as { code?: unknown } | null)?.code;
    const message = error instanceof Error ? error.message : '';
    if (code === 'ERR_PICKER_CANCELLED' || /cancel/i.test(message)) return null;
    throw new BackupError('Non riesco ad aprire la scelta della cartella.');
  }
}

/** Cartella attuale di "Salva sul telefono", da mostrare (null se non ancora scelta). */
export async function backupFolderLabel(db: Db): Promise<string | null> {
  const uri = await getSetting<string>(db, SETTING_KEYS.backupFolderUri);
  return uri ? folderLabel(uri) : null;
}

// ---------------------------------------------------------------- Google Drive

export interface DriveState {
  configured: boolean;
  email: string | null;
  lastDriveBackupAt: string | null;
  frequency: BackupFrequency;
  wifiOnly: boolean;
  failures: number;
  lastError: string | null;
}

export async function loadDriveState(db: Db): Promise<DriveState> {
  return {
    configured: isDriveConfigured(),
    email: await getSetting<string>(db, SETTING_KEYS.driveAccountEmail),
    lastDriveBackupAt: await getSetting<string>(db, SETTING_KEYS.lastDriveBackupAt),
    frequency: parseBackupFrequency(await getSetting<unknown>(db, SETTING_KEYS.driveAutoBackup)),
    wifiOnly: (await getSetting<boolean>(db, SETTING_KEYS.driveWifiOnly)) ?? true,
    failures: (await getSetting<number>(db, SETTING_KEYS.driveFailures)) ?? 0,
    lastError: await getSetting<string>(db, SETTING_KEYS.driveLastError),
  };
}

/** "Collega Google Drive". Restituisce false se l'utente ha annullato. */
export async function connect(db: Db): Promise<boolean> {
  const email = await connectDrive();
  if (!email) return false;
  await setSetting(db, SETTING_KEYS.driveAccountEmail, email);
  await setSetting(db, SETTING_KEYS.driveFailures, 0);
  await deleteSetting(db, SETTING_KEYS.driveLastError);
  return true;
}

/** "Scollega": revoca l'accesso; i file su Drive restano. */
export async function disconnect(db: Db): Promise<void> {
  await disconnectDrive();
  for (const key of [
    SETTING_KEYS.driveAccountEmail,
    SETTING_KEYS.driveFolderId,
    SETTING_KEYS.lastDriveBackupAt,
    SETTING_KEYS.driveBackupFingerprint,
    SETTING_KEYS.driveLastError,
    SETTING_KEYS.driveFailures,
  ]) {
    await deleteSetting(db, key);
  }
}

async function folderId(db: Db): Promise<string> {
  const id = await ensureBackupFolder(await getSetting<string>(db, SETTING_KEYS.driveFolderId));
  await setSetting(db, SETTING_KEYS.driveFolderId, id);
  return id;
}

async function runDriveBackup(db: Db): Promise<void> {
  const folder = await folderId(db);
  // Impronta presa PRIMA di creare lo ZIP: se i dati cambiano nel frattempo, il prossimo automatico lo vede.
  const fingerprint = await dataFingerprint(db);
  const { file } = await createCacheBackup(db);
  try {
    await uploadBackup(file, folder);
  } finally {
    clearCacheBackups();
  }
  await pruneBackups(folder).catch(() => 0);
  const at = nowTimestamp();
  await setSetting(db, SETTING_KEYS.lastDriveBackupAt, at);
  await setSetting(db, SETTING_KEYS.driveBackupFingerprint, fingerprint);
  await setSetting(db, SETTING_KEYS.driveFailures, 0);
  await deleteSetting(db, SETTING_KEYS.driveLastError);
  await recordBackup(db, 'drive', at);
}

/** "Backup su Drive ora". */
export async function backupToDriveNow(db: Db): Promise<void> {
  await exclusive('drive', () => runDriveBackup(db));
}

// ---------------------------------------------------------------- backup prima dell'aggiornamento

/** Dove va il backup prima dell'aggiornamento (v1.4, SPEC.md P64): Drive se è collegato, se no il telefono. */
export async function updateBackupTarget(db: Db): Promise<'drive' | 'telefono'> {
  const email = isDriveConfigured() ? await getSetting<string>(db, SETTING_KEYS.driveAccountEmail) : null;
  return email ? 'drive' : 'telefono';
}

/** Ultimo backup riuscito di qualsiasi tipo (ISO 8601), o null. */
export async function lastBackupAt(db: Db): Promise<string | null> {
  return getSetting<string>(db, SETTING_KEYS.lastBackupAt);
}

export type UpdateBackupResult = { where: 'drive' } | { where: 'telefono'; folder: string };

/**
 * «Fai un backup e aggiorna»: su Drive se è collegato, se no nella cartella dei backup del telefono
 * (la prima volta si sceglie).
 * @returns null se l'utente ha chiuso la scelta della cartella: il backup non è stato fatto
 */
export async function backupBeforeUpdate(db: Db): Promise<UpdateBackupResult | null> {
  if ((await updateBackupTarget(db)) === 'drive') {
    await backupToDriveNow(db);
    return { where: 'drive' };
  }
  const saved = await saveBackupToPhone(db, false);
  return saved ? { where: 'telefono', folder: saved.folder } : null;
}

async function onWifi(): Promise<boolean> {
  try {
    const state = await Network.getNetworkStateAsync();
    return state.type === Network.NetworkStateType.WIFI && state.isConnected === true;
  } catch {
    return false;
  }
}

/**
 * Backup automatico: controlla le condizioni e, se servono, lo fa in sottofondo.
 * Gli errori non interrompono l'uso dell'app: si contano, e dopo 3 di fila compare un avviso in Home.
 * @returns true se è stato fatto un backup
 */
export async function maybeAutoBackup(db: Db): Promise<boolean> {
  if (activity !== null || !isDriveConfigured()) return false;
  const state = await loadDriveState(db);
  const vehicles = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM vehicles');
  const decision = autoBackupDecision({
    connected: state.email !== null,
    frequency: state.frequency,
    hasData: (vehicles?.n ?? 0) > 0,
    lastDriveBackupAt: state.lastDriveBackupAt,
    fingerprintAtLastBackup: await getSetting<string>(db, SETTING_KEYS.driveBackupFingerprint),
    currentFingerprint: await dataFingerprint(db),
    wifiOnly: state.wifiOnly,
    onWifi: state.wifiOnly ? await onWifi() : true,
    now: now(),
  });
  if (decision !== 'parti') return false;
  try {
    await exclusive('auto', () => runDriveBackup(db));
    return true;
  } catch (error) {
    if (error instanceof BackupError) return false; // un'altra operazione era in corso
    const message = error instanceof Error ? error.message : String(error);
    await setSetting(db, SETTING_KEYS.driveFailures, state.failures + 1);
    await setSetting(db, SETTING_KEYS.driveLastError, message);
    return false;
  }
}

export async function listDriveBackups(db: Db): Promise<DriveBackup[]> {
  return listBackups(await folderId(db));
}

// ---------------------------------------------------------------- ripristino

/** Controlla un file scelto dall'utente (selettore di sistema). */
export function prepareFromFile(uri: string): PreparedRestore {
  return prepareRestore(new File(uri));
}

/** Scarica un backup da Drive nella cache e lo controlla. */
export async function prepareFromDrive(backup: DriveBackup): Promise<PreparedRestore> {
  return exclusive('download', async () => {
    const dir = new Directory(Paths.cache, 'scaricati');
    if (dir.exists) dir.delete();
    dir.create({ intermediates: true });
    const file = new File(dir, 'backup-da-drive.zip');
    await downloadBackup(backup.id, file);
    return prepareRestore(file);
  });
}

/**
 * Ripristino confermato: copia di sicurezza, sostituzione dei dati, poi aggiorna le impostazioni
 * di questo telefono (il backup ripristinato conta come backup esistente).
 */
export async function restore(db: Db, prepared: PreparedRestore): Promise<void> {
  await exclusive('restore', async () => {
    await performRestore(db, prepared);
    if ((await getSetting<string>(db, SETTING_KEYS.lastBackupAt)) === null) {
      await setSetting(db, SETTING_KEYS.lastBackupAt, prepared.manifest.createdAt);
    }
    // Questi dati esistono già in un backup: il backup automatico non deve ricaricarli subito.
    await setSetting(db, SETTING_KEYS.driveBackupFingerprint, await dataFingerprint(db));
  });
}

export { BackupError, DriveError };
export type { DriveBackup, PreparedRestore };
