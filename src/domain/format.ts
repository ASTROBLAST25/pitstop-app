/**
 * Formati italiani per mostrare e leggere i valori (SPEC.md §2 e §11).
 * - date: gg/mm/aaaa
 * - km: punto per le migliaia ("193.000 km")
 * Nei campi km si accettano sia "193000" sia "193.000" (i punti delle migliaia vengono ignorati).
 */
import { format } from 'date-fns';

import { fromIsoDate, type IsoDate } from './clock';

/** Raggruppa le migliaia con il punto: 193000 → "193.000". */
export function groupThousands(value: number): string {
  const sign = value < 0 ? '-' : '';
  const digits = String(Math.trunc(Math.abs(value)));
  return sign + digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/** 193000 → "193.000 km". */
export function formatKm(value: number): string {
  return `${groupThousands(value)} km`;
}

/** '2026-12-07' → "07/12/2026". */
export function formatDate(value: IsoDate): string {
  return format(fromIsoDate(value), 'dd/MM/yyyy');
}

/**
 * Legge un numero intero scritto dall'utente (km, anno).
 * Accetta spazi e punti delle migliaia ("193.000"); rifiuta virgole, lettere e decimali.
 * Restituisce null se il testo non è un intero valido.
 */
export function parseIntegerInput(text: string): number | null {
  const cleaned = text.replace(/[\s.]/g, '');
  if (!/^\d+$/.test(cleaned)) return null;
  const value = Number(cleaned);
  return Number.isSafeInteger(value) ? value : null;
}
