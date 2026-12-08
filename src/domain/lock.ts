/**
 * Regole del blocco con impronta o PIN (SPEC.md §10, P16).
 *
 * - All'avvio l'app è bloccata, se il blocco è attivo.
 * - Torna bloccata quando si rientra dopo almeno N secondi passati in un'altra app
 *   (predefinito 60). Non c'è "subito": fotocamera, selettori di file e foto, menu di
 *   condivisione e accesso Google portano l'app in background per qualche secondo.
 * - Si usa l'orologio vero (Date.now), non la data simulata degli strumenti sviluppatore.
 */

/** Tempi di blocco tra cui scegliere, in secondi. */
export const LOCK_DELAYS = [60, 300, 900] as const;
export const DEFAULT_LOCK_DELAY = 60;

/** Un valore salvato non valido torna al predefinito. */
export function normalizeLockDelay(value: unknown): number {
  return typeof value === 'number' && (LOCK_DELAYS as readonly number[]).includes(value) ? value : DEFAULT_LOCK_DELAY;
}

/** 60 → "1 minuto", 300 → "5 minuti". */
export function lockDelayLabel(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  return minutes === 1 ? '1 minuto' : `${minutes} minuti`;
}

/**
 * true se al ritorno nell'app bisogna bloccarla: è rimasta in background almeno `delaySeconds`.
 * `backgroundAtMs` null = non risulta uscita (per esempio durante lo sblocco stesso).
 */
export function shouldLockOnResume(backgroundAtMs: number | null, nowMs: number, delaySeconds: number): boolean {
  if (backgroundAtMs === null) return false;
  return nowMs - backgroundAtMs >= delaySeconds * 1000;
}
