/**
 * Il collegamento con Android del lavoro ad app chiusa (v1.5, SPEC.md P75; la logica è in work.ts).
 *
 * - defineBackgroundWork: in index.ts, fuori da ogni schermata, perché Android può avviare solo
 *   questo codice con l'app chiusa (come il widget).
 * - ensureBackgroundWorkRegistered: dall'app aperta, dopo il primo avvio; Android poi ricorda il
 *   lavoro e lo fa partire circa ogni 12 ore, quando c'è internet.
 * - Il database si apre su una connessione sua, con le chiavi esterne attive e un'attesa se l'app
 *   aperta sta scrivendo; si chiude alla fine.
 */
import * as BackgroundTask from 'expo-background-task';
import Constants from 'expo-constants';
import { File, Paths } from 'expo-file-system';
import { openDatabaseAsync } from 'expo-sqlite';
import * as TaskManager from 'expo-task-manager';

import { LATEST_SCHEMA_VERSION } from '@/backup/data';
import { restoreMarkerExists } from '@/backup/device-files';
import { maybeAutoBackup } from '@/backup/service';
import { DATABASE_NAME, wrapExpoDatabase } from '@/db/database';
import { today } from '@/domain/clock';
import { getPermission, presentUpdateNotification } from '@/notifications/system';

import { fetchLatestRelease } from './release';
import {
  BACKGROUND_INTERVAL_MINUTES,
  BACKGROUND_TASK_NAME,
  runBackgroundWork,
  type BackgroundDeps,
  type BackgroundOutcome,
} from './work';

function phoneDeps(): BackgroundDeps {
  return {
    databaseExists: () => new File(Paths.document, 'SQLite', DATABASE_NAME).exists,
    restoreInProgress: restoreMarkerExists,
    openDatabase: async () => {
      const database = await openDatabaseAsync(DATABASE_NAME, { useNewConnection: true });
      await database.execAsync('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 10000;');
      return { db: wrapExpoDatabase(database), close: () => database.closeAsync() };
    },
    latestSchemaVersion: LATEST_SCHEMA_VERSION,
    isDev: __DEV__,
    currentVersion: () => Constants.expoConfig?.version ?? '0',
    today,
    fetchLatestRelease,
    notificationsAllowed: async () => (await getPermission()) === 'concesso',
    notifyUpdate: presentUpdateNotification,
    autoBackup: maybeAutoBackup,
  };
}

/** Da chiamare una volta, in index.ts. */
export function defineBackgroundWork(): void {
  TaskManager.defineTask(BACKGROUND_TASK_NAME, async () => {
    await runBackgroundWork(phoneDeps());
    // Sempre "riuscito": un fallimento farebbe riprovare Android subito; gli errori del backup si
    // contano già (avviso in Home dopo 3 di fila).
    return BackgroundTask.BackgroundTaskResult.Success;
  });
}

/** Chiede ad Android di far partire il lavoro ogni tanto (se non l'ha già chiesto). Non fallisce mai. */
export async function ensureBackgroundWorkRegistered(): Promise<void> {
  try {
    if ((await BackgroundTask.getStatusAsync()) !== BackgroundTask.BackgroundTaskStatus.Available) return;
    if (await TaskManager.isTaskRegisteredAsync(BACKGROUND_TASK_NAME)) return;
    await BackgroundTask.registerTaskAsync(BACKGROUND_TASK_NAME, { minimumInterval: BACKGROUND_INTERVAL_MINUTES });
  } catch {
    // senza il lavoro ad app chiusa l'app funziona come prima
  }
}

/**
 * Solo strumenti sviluppatore: fa subito lo stesso lavoro, con l'app aperta. (Android, invece, con
 * l'app aperta non lo fa mai partire: lo rimanda, per non rallentarla.)
 */
export function runBackgroundWorkNow(): Promise<BackgroundOutcome> {
  return runBackgroundWork(phoneDeps());
}
