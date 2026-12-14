/**
 * Registro degli errori (v1.4, SPEC.md P65). Solo calcoli, per i test.
 * Se l'app va in errore si salva sul telefono cosa è successo: quando, versione, schermata,
 * tipo e messaggio dell'errore. Niente dati delle auto. Si tengono gli ultimi 20.
 * Non parte niente da solo: si vede in Impostazioni → Informazioni e si può allegare al Feedback.
 */
export const ERROR_LOG_MAX = 20;
/** Lunghezza massima del messaggio salvato. */
export const ERROR_MESSAGE_MAX = 300;

export interface ErrorEntry {
  /** Istante (ISO 8601). */
  at: string;
  appVersion: string;
  /** Schermata in cui è successo, es. "/rifornimento/nuovo", o null se non si sa. */
  screen: string | null;
  /** Tipo dell'errore, es. "TypeError". */
  name: string;
  message: string;
  /** true se l'app si è chiusa per l'errore. */
  fatal: boolean;
}

/** Tipo e messaggio di un errore qualsiasi, con il messaggio accorciato. */
export function describeError(error: unknown): { name: string; message: string } {
  const name = error instanceof Error && error.name ? error.name : 'Errore';
  const raw = error instanceof Error ? error.message : typeof error === 'string' ? error : String(error);
  const message = raw.replace(/\s+/g, ' ').trim() || '(nessun messaggio)';
  return {
    name: name.slice(0, 60),
    message: message.length > ERROR_MESSAGE_MAX ? `${message.slice(0, ERROR_MESSAGE_MAX - 1)}…` : message,
  };
}

/** Aggiunge un errore in cima e tiene solo gli ultimi `max`. */
export function addErrorEntry(list: readonly ErrorEntry[], entry: ErrorEntry, max = ERROR_LOG_MAX): ErrorEntry[] {
  return [entry, ...list].slice(0, max);
}

function isEntry(value: unknown): value is ErrorEntry {
  if (typeof value !== 'object' || value === null) return false;
  const e = value as Record<string, unknown>;
  return (
    typeof e.at === 'string' &&
    typeof e.appVersion === 'string' &&
    (e.screen === null || typeof e.screen === 'string') &&
    typeof e.name === 'string' &&
    typeof e.message === 'string' &&
    typeof e.fatal === 'boolean'
  );
}

/** Legge il file del registro: un file rovinato o di un altro formato conta come vuoto. */
export function parseErrorLog(text: string | null): ErrorEntry[] {
  if (!text) return [];
  try {
    const data: unknown = JSON.parse(text);
    return Array.isArray(data) ? data.filter(isEntry).slice(0, ERROR_LOG_MAX) : [];
  } catch {
    return [];
  }
}

function formatAt(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** Una riga breve per l'elenco: "14/12/2026 10:30 · versione 1.4.0 · /km". */
export function errorHeadline(entry: ErrorEntry): string {
  return [formatAt(entry.at), `versione ${entry.appVersion}`, entry.screen ?? 'schermata non nota'].join(' · ');
}

/** Il testo del file "errori-pitstop.txt" da allegare al Feedback. */
export function errorLogText(entries: readonly ErrorEntry[]): string {
  const lines = ['Errori registrati da PitStop (dal più recente)', ''];
  entries.forEach((e, i) => {
    lines.push(`${i + 1}. ${errorHeadline(e)}${e.fatal ? ' · app chiusa' : ''}`);
    lines.push(`   ${e.name}: ${e.message}`);
  });
  if (entries.length === 0) lines.push('Nessun errore.');
  return `${lines.join('\n')}\n`;
}
