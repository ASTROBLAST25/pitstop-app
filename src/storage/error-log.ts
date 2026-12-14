/**
 * Registro degli errori sul telefono (v1.4, SPEC.md P65): il file errori.json nella memoria
 * dell'app. Non va nei backup (è di questo telefono) e non parte niente da solo.
 * Scrittura SINCRONA: dopo un errore grave l'app si chiude subito, e una scrittura in sospeso
 * andrebbe persa.
 */
import { File, Paths } from 'expo-file-system';
import Constants from 'expo-constants';

import { addErrorEntry, describeError, errorLogText, parseErrorLog, type ErrorEntry } from '@/domain/error-log';

const LOG_NAME = 'errori.json';
const REPORT_NAME = 'errori-pitstop.txt';

/** Schermata aperta adesso, aggiornata dalla struttura principale. */
let currentScreen: string | null = null;

export function setCurrentScreen(path: string | null): void {
  currentScreen = path;
}

function logFile(): File {
  return new File(Paths.document, LOG_NAME);
}

export function readErrors(): ErrorEntry[] {
  try {
    const file = logFile();
    return file.exists ? parseErrorLog(file.textSync()) : [];
  } catch {
    return [];
  }
}

function writeErrors(list: readonly ErrorEntry[]): void {
  const file = logFile();
  if (!file.exists) file.create();
  file.write(JSON.stringify(list));
}

/** Salva un errore. Non lancia mai: il registro non deve causare altri errori. */
export function recordError(error: unknown, fatal: boolean): void {
  try {
    const { name, message } = describeError(error);
    const entry: ErrorEntry = {
      at: new Date().toISOString(),
      appVersion: Constants.expoConfig?.version ?? '—',
      screen: currentScreen,
      name,
      message,
      fatal,
    };
    writeErrors(addErrorEntry(readErrors(), entry));
  } catch {
    // niente da fare
  }
}

export function clearErrors(): void {
  try {
    const file = logFile();
    if (file.exists) file.delete();
  } catch {
    // niente da fare
  }
}

/** Il file "errori-pitstop.txt" nella cache, da allegare al Feedback. */
export function writeErrorReport(): string {
  const file = new File(Paths.cache, REPORT_NAME);
  if (file.exists) file.delete();
  file.create();
  file.write(errorLogText(readErrors()));
  return file.uri;
}

let installed = false;

/**
 * Registra gli errori non gestiti dell'app. Il gestore di prima resta: nella versione di prova
 * mostra ancora il riquadro rosso, nell'app vera chiude l'app come prima.
 */
export function installErrorLogger(): void {
  if (installed) return;
  installed = true;
  const previous = ErrorUtils.getGlobalHandler();
  ErrorUtils.setGlobalHandler((error, isFatal) => {
    recordError(error, isFatal === true);
    previous(error, isFatal);
  });
}
