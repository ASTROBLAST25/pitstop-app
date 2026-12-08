/**
 * File CSV da aprire con Excel in italiano (SPEC.md §9.3, CA-23).
 *
 * - Separatore `;`, righe che finiscono con CR LF, codifica UTF-8 con BOM (così Excel legge
 *   bene le lettere accentate). Niente riga "sep=;": con quella Excel ignora il BOM.
 * - Numeri con la virgola dei decimali e senza il punto delle migliaia ("1234,50"), così Excel
 *   li tratta come numeri.
 * - Date gg/mm/aaaa; sì/no per i valori veri o falsi.
 * - Un campo con `;`, virgolette o a capo va tra virgolette (quelle interne raddoppiate).
 * - Un testo scritto dall'utente che comincia con = + - @ prende davanti un apostrofo, così
 *   Excel non lo scambia per una formula.
 */
import type { IsoDate } from './clock';
import { formatDate } from './format';

export const CSV_SEPARATOR = ';';
export const CSV_BOM = '﻿';
const NEWLINE = '\r\n';

/** Mette tra virgolette il campo, se serve. */
export function csvField(value: string): string {
  return /[;"\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/** Contenuto completo del file: BOM, intestazione e righe. Le celle sono già testi formattati. */
export function toCsv(header: readonly string[], rows: readonly (readonly string[])[]): string {
  const lines = [header, ...rows].map((cells) => cells.map(csvField).join(CSV_SEPARATOR));
  return CSV_BOM + lines.join(NEWLINE) + NEWLINE;
}

/** Testo scritto dall'utente (null → vuoto), protetto dalle formule di Excel. */
export function csvText(value: string | null | undefined): string {
  if (!value) return '';
  return /^[=+\-@]/.test(value) ? `'${value}` : value;
}

/** '2026-12-01' → "01/12/2026"; null → vuoto. */
export function csvDate(value: IsoDate | null | undefined): string {
  return value ? formatDate(value) : '';
}

/** Intero senza punti delle migliaia: 193000 → "193000"; null → vuoto. */
export function csvInt(value: number | null | undefined): string {
  return value === null || value === undefined ? '' : String(Math.round(value));
}

/** Numero con `decimals` decimali e la virgola: (2850, 2) → "28,50". Il valore è in unità × 10^decimals. */
export function csvScaled(value: number | null | undefined, decimals: number): string {
  if (value === null || value === undefined) return '';
  const factor = 10 ** decimals;
  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(Math.round(value));
  const whole = Math.trunc(abs / factor);
  if (decimals === 0) return `${sign}${whole}`;
  return `${sign}${whole},${String(abs % factor).padStart(decimals, '0')}`;
}

/** Centesimi → euro con due decimali: 123450 → "1234,50". */
export function csvEuro(cents: number | null | undefined): string {
  return csvScaled(cents, 2);
}

export function csvBool(value: boolean): string {
  return value ? 'sì' : 'no';
}
