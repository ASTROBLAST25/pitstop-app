/**
 * Feedback (v1.3, SPEC.md P61): "Invia un feedback" in Impostazioni → Informazioni.
 * Scelte dell'utente del 13/12/2026: lo usano l'amico e chi scarica l'app dal sito; arriva per email
 * a un indirizzo creato solo per PitStop (il codice è pubblico: mai l'indirizzo personale); dentro ci
 * sono il tipo (problema o idea), il testo, la versione di PitStop, il modello del telefono, la
 * versione di Android e, se si vuole, uno screenshot scelto dalla galleria. Nessun dato delle auto.
 */

/**
 * Indirizzo che riceve i messaggi: creato dall'utente solo per PitStop (13/12/2026), pubblico.
 * Se è vuoto, "Invia" dice che l'indirizzo non è ancora pronto.
 */
export const FEEDBACK_EMAIL: string = 'pitstop.app.feedback@gmail.com';

export type FeedbackKind = 'problema' | 'idea';

export const FEEDBACK_KINDS: readonly { value: FeedbackKind; label: string }[] = [
  { value: 'problema', label: 'Problema' },
  { value: 'idea', label: 'Idea' },
];

export const FEEDBACK_MIN_LENGTH = 10;
export const FEEDBACK_MAX_LENGTH = 2000;

export interface FeedbackDevice {
  appVersion: string;
  /** "Samsung SM-G973F" (null se Android non lo dice). */
  phoneModel: string | null;
  /** "14" (null se Android non lo dice). */
  androidVersion: string | null;
}

export interface FeedbackErrors {
  kind?: string;
  text?: string;
}

export function validateFeedback(kind: FeedbackKind | null, text: string): FeedbackErrors {
  const errors: FeedbackErrors = {};
  if (!kind) errors.kind = 'Scegli se è un problema o un\'idea.';
  const length = text.trim().length;
  if (length === 0) errors.text = 'Scrivi il messaggio.';
  else if (length < FEEDBACK_MIN_LENGTH) errors.text = 'Scrivi qualche parola in più.';
  else if (length > FEEDBACK_MAX_LENGTH) errors.text = `Al massimo ${FEEDBACK_MAX_LENGTH} caratteri.`;
  return errors;
}

/** "PitStop 1.3 – Problema". */
export function feedbackSubject(kind: FeedbackKind, appVersion: string): string {
  const label = kind === 'problema' ? 'Problema' : 'Idea';
  return `PitStop ${appVersion.replace(/\.0$/, '')} – ${label}`;
}

/** Il testo dell'email: il messaggio e, sotto, i dati del telefono. */
export function feedbackBody(text: string, device: FeedbackDevice, hasScreenshot: boolean, errorCount = 0): string {
  return [
    text.trim(),
    '',
    '—',
    `Versione di PitStop: ${device.appVersion}`,
    `Telefono: ${device.phoneModel ?? 'non indicato'}`,
    `Android: ${device.androidVersion ?? 'non indicato'}`,
    ...(hasScreenshot ? ['Screenshot: in allegato'] : []),
    ...(errorCount > 0 ? [`Errori registrati: ${errorCount}, in allegato (errori-pitstop.txt)`] : []),
  ].join('\n');
}

/** "Samsung" + "SM-G973F" → "Samsung SM-G973F" (senza ripetere la marca se è già nel modello). */
export function phoneModelText(brand: string | null, model: string | null): string | null {
  const m = model?.trim() || null;
  const b = brand?.trim() || null;
  if (!m) return b;
  if (!b || m.toLowerCase().startsWith(b.toLowerCase())) return m;
  return `${b.charAt(0).toUpperCase()}${b.slice(1)} ${m}`;
}

/**
 * Ritorno dalla posta (P69, corretto il 15/12/2026). Android non dice se il messaggio è partito,
 * né se la scelta dell'app di posta è stata chiusa senza aprirne una: un ritorno così rapido vuol
 * dire che la posta quasi certamente non è stata usata, e la pagina resta aperta con il testo.
 */
export const QUICK_RETURN_MS = 4000;

export function closeAfterMail(elapsedMs: number): boolean {
  return elapsedMs >= QUICK_RETURN_MS;
}
