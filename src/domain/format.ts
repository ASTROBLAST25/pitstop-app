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
 * La data con il suo articolo: "il 07/12/2026", ma "l'08/12/2026" e "dell'11/12/2026"
 * (otto e undici cominciano per vocale). L'articolo si scrive anche maiuscolo ("Il", "Dal").
 */
export function withArticle(article: 'il' | 'Il' | 'del' | 'dal' | 'Dal' | 'al', value: IsoDate): string {
  const date = formatDate(value);
  if (!date.startsWith('08') && !date.startsWith('11')) return `${article} ${date}`;
  const elided = { il: "l'", del: "dell'", dal: "dall'", al: "all'" }[article.toLowerCase() as 'il' | 'del' | 'dal' | 'al'];
  return `${article[0] === article[0].toUpperCase() ? elided.toUpperCase().slice(0, 1) + elided.slice(1) : elided}${date}`;
}

/** Spazio che non va a capo tra un numero e la sua unità (km, €, mesi…): "10.270 km" resta intero. */
export function keepUnits(text: string): string {
  return text
    .replace(/(\d) (?=(?:km|€|mesi|mese|giorni|giorno|anni|anno|litri|l|L|CV|cv|kW)(?![a-zàèéìòù]))/g, '$1\u00a0')
    .replace(/≈ (?=\d)/g, '≈\u00a0');
}

/** 123450 centesimi → "1.234,50 €". */
export function formatEuro(cents: number): string {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(Math.round(cents));
  const euros = Math.trunc(abs / 100);
  const rest = String(abs % 100).padStart(2, '0');
  return `${sign}${groupThousands(euros)},${rest} €`;
}

/**
 * Legge un importo in euro scritto dall'utente e lo restituisce in centesimi (SPEC.md §5.2, §11).
 * Accetta "45", "45,5", "45,50", "45.50", "1.234,50", "1.500" (= 1500 €), "€ 12" e spazi.
 * Regola per il punto da solo: se è seguito da esattamente 3 cifre separa le migliaia, altrimenti
 * è la virgola dei decimali ("1.5" = 1,50 €).
 * Restituisce null se il testo non è un importo valido (al massimo 2 decimali).
 */
export function parseEuroInput(text: string): number | null {
  let cleaned = text.replace(/[\s€]/g, '');
  if (!cleaned) return null;

  const hasComma = cleaned.includes(',');
  const dots = (cleaned.match(/\./g) ?? []).length;
  if (hasComma) {
    // La virgola è il separatore dei decimali; i punti, se ci sono, separano le migliaia.
    if (dots > 0 && !/^\d{1,3}(\.\d{3})+,/.test(cleaned)) return null;
    cleaned = cleaned.replace(/\./g, '').replace(',', '.');
  } else if (dots > 1 || /^\d+\.\d{3}$/.test(cleaned)) {
    if (!/^\d{1,3}(\.\d{3})+$/.test(cleaned)) return null;
    cleaned = cleaned.replace(/\./g, '');
  }

  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(cleaned);
  if (!match) return null;
  const cents = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
  return Number.isSafeInteger(cents) ? cents : null;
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
