/**
 * Impostazioni dell'app: coppie chiave → valore salvate nel database (SPEC.md §5.3, tabella settings).
 * I valori sono salvati come JSON.
 */
import { nowTimestamp } from '@/domain/clock';

import type { Db } from './database';

export const SETTING_KEYS = {
  /** Veicolo mostrato nelle schede (id). */
  selectedVehicleId: 'selected_vehicle_id',
  /** true quando il primo avvio guidato è completato. */
  onboardingDone: 'onboarding_done',
  /** true quando la schermata che spiega le notifiche è già stata mostrata (SPEC.md §6.3). */
  notificationIntroShown: 'notification_intro_shown',
  /** Istante della fine del primo avvio: da qui si contano i giorni senza backup (SPEC.md §7.5). */
  firstLaunchDoneAt: 'first_launch_done_at',
  /** Istante dell'ultimo backup riuscito di qualsiasi tipo, e il tipo ('file' o 'drive'). */
  lastBackupAt: 'last_backup_at',
  lastBackupKind: 'last_backup_kind',
  /** Google Drive (SPEC.md §9.4): account collegato e cartella dei backup. */
  driveAccountEmail: 'drive_account_email',
  driveFolderId: 'drive_folder_id',
  /** Ultimo backup su Drive riuscito e "impronta" dei dati in quel momento. */
  lastDriveBackupAt: 'last_drive_backup_at',
  driveBackupFingerprint: 'drive_backup_fingerprint',
  /** Backup automatici su Drive falliti di fila e ultimo messaggio d'errore. */
  driveFailures: 'drive_failures',
  driveLastError: 'drive_last_error',
  /**
   * Backup automatico: la frequenza (P95; fino alla 1.6 era true/false, vedi parseBackupFrequency;
   * predefinita: settimanale) e l'interruttore "Solo con il Wi-Fi" (predefinito: acceso).
   */
  driveAutoBackup: 'drive_auto_backup',
  driveWifiOnly: 'drive_wifi_only',
  /** Cartella del telefono scelta per "Salva sul telefono" (indirizzo content:// di Android). */
  backupFolderUri: 'backup_folder_uri',
  /** Cartella del telefono scelta per i report PDF (v1.1, SPEC.md §9.5): indirizzo content:// di Android. */
  reportFolderUri: 'report_folder_uri',
  /** Blocco con impronta o PIN (SPEC.md §10): attivo sì/no e secondi in background prima del blocco. */
  lockEnabled: 'lock_enabled',
  lockDelaySeconds: 'lock_delay_seconds',
  /** Tema scelto (v1.1): 'sistema', 'chiaro' o 'scuro' (SPEC.md §10, P33). */
  themePreference: 'theme_preference',
  /** Ultima versione dell'app di cui si sono viste le novità (v1.1, SPEC.md §6.2 S21), es. "1.1.0". */
  whatsNewSeenVersion: 'whats_new_seen_version',
  /**
   * Veicoli (id) per cui "Sistema il tagliando" è già stato visto: applicato, rimandato con
   * "Non ora" o non necessario perché creati con i piani proposti (v1.1, SPEC.md §5.7).
   * Viaggia con i dati. Non più usato dalla P50 ("Sistema il tagliando" tolto): resta per i backup.
   */
  tagliandoReviewed: 'tagliando_reviewed_vehicles',
  /** Tendina "Tagliando" della scheda Scadenze aperta (true) o chiusa (v1.1, SPEC.md §6.2 S5). */
  deadlinesTagliandoOpen: 'deadlines_tagliando_open',
  /** Controllo del mese acceso (v1.1, SPEC.md P58): il primo sabato del mese. Predefinito: spento. */
  monthlyCheck: 'monthly_check',
  /** Promemoria «Aggiorna i km» (v1.4, SPEC.md P63). Predefinito: acceso (vuoto = acceso). */
  kmReminder: 'km_reminder',
  /** Avviso «Il tuo anno» del 31/12 (v1.6, SPEC.md P79). Predefinito: acceso (vuoto = acceso). */
  yearRecap: 'year_recap',
  /**
   * «Consumi più del solito» tolto dalla Home con «Ho capito» (P111): per ogni auto (id) il giorno
   * dell'ultimo pieno contato in quel momento. Viaggia con i dati.
   */
  consumptionDismissed: 'consumption_dismissed',
  /**
   * Auto a GPL (id) a cui non serve la scadenza del serbatoio: «Non serve» nelle Scadenze, o scadenza
   * eliminata. Viaggia con i dati.
   */
  gplTankDismissed: 'gpl_tank_dismissed',
  /** Avviso di nuova versione (v1.2, SPEC.md P59): giorno dell'ultimo controllo e rimando di "Non ora". */
  updateLastCheck: 'update_last_check',
  updateSnooze: 'update_snooze',
  /** Aggiornamento avviato con «Aggiorna» e non ancora installato (P71). */
  updatePending: 'update_pending',
  /**
   * Lavoro ad app chiusa (v1.5, P75): giorno dell'ultimo controllo di GitHub fatto in sottofondo
   * (a parte da updateLastCheck, così all'apertura la pagina dell'aggiornamento si propone ancora) e
   * ultima versione già annunciata con la notifica (una sola notifica per versione).
   */
  updateBackgroundCheck: 'update_background_check',
  updateNotified: 'update_notified',
  /** Tutorial a pagine già visto (v1.2, P60). Non più usato dalla v1.6: resta per i telefoni che ce l'hanno. */
  tutorialSeen: 'tutorial_seen',
  /** Giro dell'app già visto (v1.6, SPEC.md P85): chiave nuova, così lo vede anche chi aggiorna. */
  tourSeen: 'tour_seen',
} as const;

export type SettingKey = (typeof SETTING_KEYS)[keyof typeof SETTING_KEYS];

/**
 * Impostazioni di QUESTO telefono: non vanno nei backup e un ripristino non le cambia.
 * Così ripristinare da Drive non scollega Drive, e su un telefono nuovo la spiegazione
 * delle notifiche compare comunque. Anche il blocco resta di questo telefono: ripristinare un
 * backup su un altro telefono non deve attivarlo da solo. Anche il tema scelto (P33), le
 * cartelle scelte per i backup e per i report PDF, le novità già viste, il controllo degli
 * aggiornamenti (ultimo giorno e "Non ora"), il tutorial già visto e la tendina del tagliando
 * aperta o chiusa sono di questo telefono.
 * Tutte le altre impostazioni viaggiano con i dati.
 */
export const LOCAL_SETTING_KEYS: ReadonlySet<string> = new Set<string>([
  SETTING_KEYS.notificationIntroShown,
  SETTING_KEYS.firstLaunchDoneAt,
  SETTING_KEYS.lastBackupAt,
  SETTING_KEYS.lastBackupKind,
  SETTING_KEYS.driveAccountEmail,
  SETTING_KEYS.driveFolderId,
  SETTING_KEYS.lastDriveBackupAt,
  SETTING_KEYS.driveBackupFingerprint,
  SETTING_KEYS.driveFailures,
  SETTING_KEYS.driveLastError,
  SETTING_KEYS.driveAutoBackup,
  SETTING_KEYS.driveWifiOnly,
  SETTING_KEYS.backupFolderUri,
  SETTING_KEYS.reportFolderUri,
  SETTING_KEYS.lockEnabled,
  SETTING_KEYS.updateLastCheck,
  SETTING_KEYS.updateSnooze,
  SETTING_KEYS.updatePending,
  SETTING_KEYS.updateBackgroundCheck,
  SETTING_KEYS.updateNotified,
  SETTING_KEYS.tutorialSeen,
  SETTING_KEYS.tourSeen,
  SETTING_KEYS.lockDelaySeconds,
  SETTING_KEYS.themePreference,
  SETTING_KEYS.whatsNewSeenVersion,
  SETTING_KEYS.deadlinesTagliandoOpen,
]);

export async function getSetting<T>(db: Db, key: SettingKey): Promise<T | null> {
  const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM settings WHERE key = ?', [key]);
  if (!row) return null;
  try {
    return JSON.parse(row.value) as T;
  } catch {
    return null;
  }
}

export async function setSetting(db: Db, key: SettingKey, value: unknown): Promise<void> {
  await db.runAsync(
    `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    [key, JSON.stringify(value), nowTimestamp()],
  );
}

export async function deleteSetting(db: Db, key: SettingKey): Promise<void> {
  await db.runAsync('DELETE FROM settings WHERE key = ?', [key]);
}
