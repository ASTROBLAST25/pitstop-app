/**
 * Quando parte il backup automatico su Drive (SPEC.md §9.4, scelta P13). Solo calcoli, per i test.
 *
 * Parte all'apertura dell'app o al ritorno in primo piano se TUTTE queste condizioni sono vere:
 * Drive collegato, automatico non disattivato, ci sono dati, è passato abbastanza tempo dall'ultimo
 * backup su Drive riuscito (secondo la frequenza scelta, P95), i dati sono cambiati da allora,
 * c'è il Wi-Fi (se "solo Wi-Fi").
 * "Adesso" è l'orologio vero del telefono, mai la data simulata.
 */
export type BackupFrequency = 'disattivato' | 'giornaliero' | 'settimanale' | 'mensile';

export const BACKUP_FREQUENCIES: readonly { value: BackupFrequency; label: string }[] = [
  { value: 'disattivato', label: 'Disattivato' },
  { value: 'giornaliero', label: 'Giornaliero' },
  { value: 'settimanale', label: 'Settimanale' },
  { value: 'mensile', label: 'Mensile' },
];

const DAY_MS = 24 * 60 * 60 * 1000;

/** Mensile è di 28 giorni: a 30 la Home avvisa che il backup è vecchio, e si sovrapporrebbero. */
const EVERY_DAYS = { settimanale: 7, mensile: 28 } as const;

/**
 * La scelta salvata. Fino alla 1.6 era un interruttore (true/false): chi l'aveva spento resta
 * "disattivato", tutti gli altri "settimanale".
 */
export function parseBackupFrequency(stored: unknown): BackupFrequency {
  if (stored === false) return 'disattivato';
  return BACKUP_FREQUENCIES.find((f) => f.value === stored)?.value ?? 'settimanale';
}

/** Giornaliero: un altro giorno di calendario (non 24 ore, altrimenti salterebbe dei giorni). */
function tooSoon(frequency: Exclude<BackupFrequency, 'disattivato'>, last: number, now: Date): boolean {
  if (frequency === 'giornaliero') return new Date(last).toDateString() === now.toDateString();
  return now.getTime() - last < EVERY_DAYS[frequency] * DAY_MS;
}

/** Dopo tanti fallimenti di fila compare un avviso in Home. */
export const AUTO_BACKUP_WARN_AFTER_FAILURES = 3;

export interface AutoBackupInput {
  connected: boolean;
  frequency: BackupFrequency;
  /** false prima del primo veicolo o del ripristino: un backup vuoto non serve a nessuno. */
  hasData: boolean;
  /** Ultimo backup su Drive riuscito (ISO 8601), o null. */
  lastDriveBackupAt: string | null;
  /** Impronta dei dati al momento di quel backup, e quella di adesso. */
  fingerprintAtLastBackup: string | null;
  currentFingerprint: string;
  wifiOnly: boolean;
  onWifi: boolean;
  now: Date;
}

export type AutoBackupDecision =
  | 'parti'
  | 'non_collegato'
  | 'disattivato'
  | 'nessun_dato'
  | 'troppo_presto'
  | 'nessuna_modifica'
  | 'serve_wifi';

export function autoBackupDecision(input: AutoBackupInput): AutoBackupDecision {
  if (!input.connected) return 'non_collegato';
  if (input.frequency === 'disattivato') return 'disattivato';
  if (!input.hasData) return 'nessun_dato';
  if (input.lastDriveBackupAt) {
    const last = Date.parse(input.lastDriveBackupAt);
    if (!Number.isNaN(last) && tooSoon(input.frequency, last, input.now)) return 'troppo_presto';
  }
  if (input.fingerprintAtLastBackup !== null && input.fingerprintAtLastBackup === input.currentFingerprint) {
    return 'nessuna_modifica';
  }
  if (input.wifiOnly && !input.onWifi) return 'serve_wifi';
  return 'parti';
}

/** true se l'ultimo backup (di qualsiasi tipo) è più vecchio di 30 giorni: avviso in Home. */
export function isBackupOld(lastBackupAt: string | null, firstLaunchDoneAt: string | null, now: Date): boolean {
  const anchor = lastBackupAt ?? firstLaunchDoneAt;
  if (!anchor) return false;
  const time = Date.parse(anchor);
  return !Number.isNaN(time) && now.getTime() - time >= 30 * DAY_MS;
}

/** Backup prima dell'aggiornamento (v1.4, SPEC.md P64): non si propone se l'ultimo è recente. */
export const RECENT_BACKUP_HOURS = 24;

/** true se l'ultimo backup (di qualsiasi tipo) è di meno di 24 ore fa. Un orario nel futuro non conta. */
export function isBackupRecent(lastBackupAt: string | null, now: Date): boolean {
  if (!lastBackupAt) return false;
  const time = Date.parse(lastBackupAt);
  if (Number.isNaN(time)) return false;
  const age = now.getTime() - time;
  return age >= 0 && age < RECENT_BACKUP_HOURS * 60 * 60 * 1000;
}

/** "oggi alle 10:30", "ieri alle 22:10", altrimenti "07/12/2026 alle 18:30" (ora del telefono). */
export function describeBackupMoment(iso: string, now: Date): string {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  const time = `${p(d.getHours())}:${p(d.getMinutes())}`;
  const dayKey = (x: Date) => `${x.getFullYear()}-${x.getMonth()}-${x.getDate()}`;
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (dayKey(d) === dayKey(now)) return `oggi alle ${time}`;
  if (dayKey(d) === dayKey(yesterday)) return `ieri alle ${time}`;
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} alle ${time}`;
}
