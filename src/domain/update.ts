/**
 * Avviso di nuova versione da GitHub (v1.2, SPEC.md P59). Solo calcoli: la richiesta a GitHub e lo
 * scaricamento sono in src/state/update-check.ts.
 *
 * Scelte dell'utente del 13/12/2026:
 * - all'apertura dell'app vera (non di "PitStop (dev)"), al massimo una volta al giorno e solo con
 *   internet, si chiede a GitHub qual è l'ultima Release del repository;
 * - se è più nuova compare la pagina "È disponibile PitStop 1.x" con "Aggiorna" e "Non ora";
 * - "Aggiorna": PitStop scarica il file dell'app e apre l'installazione di Android (che chiede
 *   sempre la conferma);
 * - "Non ora": la stessa versione si ripropone dopo 7 giorni;
 * - in Impostazioni → Informazioni c'è anche "Cerca aggiornamenti".
 * Verso GitHub non parte nessun dato delle auto: solo la richiesta dell'ultima Release.
 */
import type { IsoDate } from './clock';
import { plusDays } from './schedule';
import { compareVersions } from './whats-new';

export const RELEASES_URL = 'https://api.github.com/repos/ASTROBLAST25/pitstop-app/releases/latest';
export const SNOOZE_DAYS = 7;

export interface LatestRelease {
  /** "1.3.0" (dal tag "v1.3"). */
  version: string;
  /** Indirizzo del file .apk da scaricare. */
  apkUrl: string;
  /** Peso del file in byte (0 se non si sa). */
  apkBytes: number;
  /** Le righe della sezione "Novità" della Release, se c'è (al massimo 6). */
  notes: string[];
}

/** "v1.3" → "1.3.0"; null se il tag non è una versione. */
export function versionFromTag(tag: string): string | null {
  const m = /^v?(\d+)(?:\.(\d+))?(?:\.(\d+))?$/.exec(tag.trim());
  if (!m) return null;
  return `${Number(m[1])}.${Number(m[2] ?? 0)}.${Number(m[3] ?? 0)}`;
}

/** "1.3.0" → "1.3" (lo zero finale non serve all'utente). */
export function shortVersion(version: string): string {
  return version.replace(/\.0$/, '');
}

/**
 * Le righe sotto il titolo "## Novità" del testo della Release, senza i trattini dell'elenco
 * e senza il grassetto. Si ferma al titolo seguente.
 */
export function notesFromBody(body: string): string[] {
  const lines = body.replace(/\r/g, '').split('\n');
  const start = lines.findIndex((l) => /^#{1,6}\s*novit/i.test(l.trim()));
  if (start < 0) return [];
  const notes: string[] = [];
  for (const raw of lines.slice(start + 1)) {
    const line = raw.trim();
    if (/^#{1,6}\s/.test(line)) break;
    const text = line.replace(/^[-*•]\s+/, '').replace(/\*\*/g, '').trim();
    if (text !== '') notes.push(text);
    if (notes.length === 6) break;
  }
  return notes;
}

/** Legge la risposta di GitHub ("releases/latest"); null se manca qualcosa (niente versione o niente .apk). */
export function parseLatestRelease(json: unknown): LatestRelease | null {
  if (typeof json !== 'object' || json === null) return null;
  const data = json as { tag_name?: unknown; body?: unknown; assets?: unknown; draft?: unknown; prerelease?: unknown };
  if (data.draft === true || data.prerelease === true) return null;
  const version = typeof data.tag_name === 'string' ? versionFromTag(data.tag_name) : null;
  if (!version || !Array.isArray(data.assets)) return null;
  const apk = (data.assets as { name?: unknown; browser_download_url?: unknown; size?: unknown }[]).find(
    (a) =>
      typeof a?.name === 'string' &&
      a.name.toLowerCase().endsWith('.apk') &&
      typeof a.browser_download_url === 'string' &&
      a.browser_download_url.startsWith('https://github.com/'),
  );
  if (!apk) return null;
  return {
    version,
    apkUrl: apk.browser_download_url as string,
    apkBytes: typeof apk.size === 'number' && apk.size > 0 ? apk.size : 0,
    notes: typeof data.body === 'string' ? notesFromBody(data.body) : [],
  };
}

/** Rimando di "Non ora": quale versione e fino a quando (escluso). */
export interface UpdateSnooze {
  version: string;
  until: IsoDate;
}

export function snoozeFor(version: string, today: IsoDate): UpdateSnooze {
  return { version, until: plusDays(today, SNOOZE_DAYS) };
}

/** Il controllo automatico si fa al massimo una volta al giorno. */
export function shouldCheckToday(lastCheck: IsoDate | null, today: IsoDate): boolean {
  return lastCheck !== today;
}

/**
 * Se proporre l'aggiornamento: la versione è più nuova di quella installata e non è rimandata.
 * Con `manual` (dal pulsante "Cerca aggiornamenti") il rimando non conta.
 */
export function shouldOffer(
  latest: LatestRelease | null,
  currentVersion: string,
  snooze: UpdateSnooze | null,
  today: IsoDate,
  manual = false,
): boolean {
  if (!latest || compareVersions(latest.version, currentVersion) <= 0) return false;
  if (manual || !snooze) return true;
  return !(snooze.version === latest.version && today < snooze.until);
}

/**
 * Notifica di nuova versione ad app chiusa (v1.5, SPEC.md P75): una volta sola per ogni versione più
 * nuova, e non per la versione che l'utente ha già visto e rimandato con «Non ora».
 */
export function shouldNotifyUpdate(
  latest: LatestRelease | null,
  currentVersion: string,
  snooze: UpdateSnooze | null,
  notifiedVersion: string | null,
): boolean {
  if (!latest || compareVersions(latest.version, currentVersion) <= 0) return false;
  if (notifiedVersion === latest.version) return false;
  return snooze?.version !== latest.version;
}

/** "38,9 MB". */
export function formatMegabytes(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
}

/**
 * Aggiornamento avviato con «Aggiorna» e non ancora installato (v1.5, SPEC.md P71). Android può
 * riavviare PitStop mentre l'utente concede «Installa app sconosciute»: alla riapertura la pagina
 * dell'aggiornamento si ripropone subito e il file già scaricato non si cancella.
 * Legge il valore salvato nelle impostazioni; null se manca o non è valido.
 */
export function parsePendingUpdate(value: unknown): LatestRelease | null {
  if (typeof value !== 'object' || value === null) return null;
  const v = value as Partial<LatestRelease>;
  if (typeof v.version !== 'string' || versionFromTag(v.version) === null) return null;
  if (typeof v.apkUrl !== 'string' || !v.apkUrl.startsWith('https://github.com/')) return null;
  const notes = Array.isArray(v.notes) ? v.notes.filter((n): n is string => typeof n === 'string').slice(0, 6) : [];
  const apkBytes = typeof v.apkBytes === 'number' && v.apkBytes > 0 ? v.apkBytes : 0;
  return { version: v.version, apkUrl: v.apkUrl, apkBytes, notes };
}

/** Il file già scaricato si può riusare: è della stessa versione ed è completo. */
export function canReuseDownload(
  pending: LatestRelease | null,
  release: LatestRelease,
  fileBytes: number | null,
): boolean {
  return (
    pending !== null &&
    pending.version === release.version &&
    release.apkBytes > 0 &&
    fileBytes === release.apkBytes
  );
}
