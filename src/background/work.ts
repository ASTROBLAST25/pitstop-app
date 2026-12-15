/**
 * Lavoro ad app chiusa (v1.5, SPEC.md P75; scelte dell'utente del 15/12/2026). Android lo fa
 * partire quando vuole (circa due volte al giorno, con internet), anche con PitStop chiusa:
 * 1. Notifica di nuova versione: al massimo un controllo di GitHub al giorno; una notifica sola per
 *    ogni versione nuova, e non per quella già rimandata con «Non ora». Solo nell'app vera.
 * 2. Backup automatico su Drive con le regole di sempre (maybeAutoBackup: Drive collegato, automatico
 *    attivo, 7 giorni, dati cambiati, Wi-Fi se scelto), in silenzio; gli errori si contano come
 *    sempre e dopo 3 di fila compare l'avviso in Home.
 *
 * Non si fa niente se: l'app non è mai stata aperta (nessun database), c'è un ripristino a metà,
 * il database è di una versione diversa (app aggiornata e non ancora aperta: le migrazioni le fa
 * solo l'app), il primo avvio non è finito. Ogni errore resta qui dentro: l'app non ne risente.
 *
 * Qui solo la logica, con tutto quello che tocca il telefono passato da fuori (così si prova sul PC).
 */
import type { Db } from '@/db/database';
import { getSetting, setSetting, SETTING_KEYS } from '@/db/settings';
import type { IsoDate } from '@/domain/clock';
import { shouldCheckToday, shouldNotifyUpdate, type LatestRelease, type UpdateSnooze } from '@/domain/update';

export const BACKGROUND_TASK_NAME = 'pitstop-lavoro-ad-app-chiusa';
/** Ogni quanto, al minimo, Android fa partire il lavoro (minuti): 12 ore. */
export const BACKGROUND_INTERVAL_MINUTES = 12 * 60;

export interface BackgroundDeps {
  /** false se l'app non è mai stata aperta. */
  databaseExists: () => boolean;
  restoreInProgress: () => boolean;
  /** Il database su una connessione sua; `close` va chiamata sempre. */
  openDatabase: () => Promise<{ db: Db; close: () => Promise<void> }>;
  latestSchemaVersion: number;
  /** true in "PitStop (dev)": niente controllo di GitHub (come all'apertura). */
  isDev: boolean;
  currentVersion: () => string;
  today: () => IsoDate;
  fetchLatestRelease: () => Promise<LatestRelease | null>;
  notificationsAllowed: () => Promise<boolean>;
  notifyUpdate: (release: LatestRelease) => Promise<void>;
  autoBackup: (db: Db) => Promise<boolean>;
}

export type UpdateOutcome = 'non_controllato' | 'nessuna_novita' | 'notificata' | 'notifiche_spente' | 'errore';

export type BackgroundOutcome =
  | { ran: false; reason: 'nessun_database' | 'ripristino' | 'versione_diversa' | 'primo_avvio' | 'errore' }
  | { ran: true; update: UpdateOutcome; backup: boolean };

async function checkUpdate(db: Db, deps: BackgroundDeps): Promise<UpdateOutcome> {
  if (deps.isDev) return 'non_controllato';
  const day = deps.today();
  if (!shouldCheckToday(await getSetting<string>(db, SETTING_KEYS.updateBackgroundCheck), day)) return 'non_controllato';
  try {
    const latest = await deps.fetchLatestRelease();
    await setSetting(db, SETTING_KEYS.updateBackgroundCheck, day);
    const snooze = await getSetting<UpdateSnooze>(db, SETTING_KEYS.updateSnooze);
    const notified = await getSetting<string>(db, SETTING_KEYS.updateNotified);
    if (!latest || !shouldNotifyUpdate(latest, deps.currentVersion(), snooze, notified)) return 'nessuna_novita';
    if (!(await deps.notificationsAllowed())) return 'notifiche_spente';
    await deps.notifyUpdate(latest);
    await setSetting(db, SETTING_KEYS.updateNotified, latest.version);
    return 'notificata';
  } catch {
    return 'errore'; // senza internet: si riprova la volta dopo
  }
}

export async function runBackgroundWork(deps: BackgroundDeps): Promise<BackgroundOutcome> {
  try {
    if (!deps.databaseExists()) return { ran: false, reason: 'nessun_database' };
    if (deps.restoreInProgress()) return { ran: false, reason: 'ripristino' };
    const { db, close } = await deps.openDatabase();
    try {
      const version = (await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version'))?.user_version ?? 0;
      if (version !== deps.latestSchemaVersion) return { ran: false, reason: 'versione_diversa' };
      if ((await getSetting<boolean>(db, SETTING_KEYS.onboardingDone)) !== true) return { ran: false, reason: 'primo_avvio' };
      const update = await checkUpdate(db, deps);
      let backup = false;
      try {
        backup = await deps.autoBackup(db);
      } catch {
        backup = false;
      }
      return { ran: true, update, backup };
    } finally {
      await close().catch(() => undefined);
    }
  } catch {
    return { ran: false, reason: 'errore' };
  }
}
