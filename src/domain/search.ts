/**
 * Ricerca e filtri degli elenchi (v1.1, SPEC.md §6.2 S2 e S9).
 *
 * - La ricerca trova tutte le parole scritte, in qualsiasi ordine, senza badare a maiuscole e
 *   accenti ("perche" trova "perché").
 * - Interventi: descrizione, officina, note, nome della categoria e lavori spuntati (dalla v1.1:
 *   "filtro aria" trova il tagliando che lo comprendeva); filtri per anno o periodo e per categoria.
 * - Rifornimenti: distributore e note; filtri per anno e per carburante.
 */
import type { IsoDate } from './clock';
import { withArticle } from './format';
import type { FuelEntry, FuelKind } from './fuel';
import type { ServiceRecord } from './service';

const ACCENTS: Record<string, string> = {
  à: 'a', á: 'a', â: 'a', ä: 'a', ã: 'a', å: 'a',
  è: 'e', é: 'e', ê: 'e', ë: 'e',
  ì: 'i', í: 'i', î: 'i', ï: 'i',
  ò: 'o', ó: 'o', ô: 'o', ö: 'o', õ: 'o',
  ù: 'u', ú: 'u', û: 'u', ü: 'u',
  ç: 'c', ñ: 'n',
};

/** Minuscolo e senza accenti, per confrontare. (Senza String.normalize: non c'è dappertutto.) */
export function normalizeSearch(text: string): string {
  return text.toLowerCase().replace(/[àáâäãåèéêëìíîïòóôöõùúûüçñ]/g, (c) => ACCENTS[c] ?? c);
}

/** Le parole della ricerca, già normalizzate. Ricerca vuota = nessuna parola. */
export function searchWords(query: string): string[] {
  return normalizeSearch(query).split(/\s+/).filter((w) => w !== '');
}

/** true se ogni parola compare in almeno uno dei testi (anche in mezzo a una parola). */
export function matchesSearch(words: readonly string[], texts: readonly (string | null | undefined)[]): boolean {
  if (words.length === 0) return true;
  const haystack = normalizeSearch(texts.filter((t): t is string => !!t).join('\n'));
  return words.every((w) => haystack.includes(w));
}

/** Periodo "dal … al …": una delle due date può mancare. */
export interface Period {
  from: IsoDate | null;
  to: IsoDate | null;
}

/** Mette in ordine le due date (se l'utente le inverte) e scarta un periodo vuoto. */
export function normalizePeriod(period: Period): Period | null {
  const { from, to } = period;
  if (from === null && to === null) return null;
  if (from !== null && to !== null && from > to) return { from: to, to: from };
  return { from, to };
}

export function inPeriod(date: IsoDate, period: Period): boolean {
  return (period.from === null || date >= period.from) && (period.to === null || date <= period.to);
}

/** "Dal 01/03/2026 al 30/09/2026", "Dal 01/03/2026", "Fino al 30/09/2026". */
export function periodLabel(period: Period): string {
  if (period.from !== null && period.to !== null) return `${withArticle('Dal', period.from)} ${withArticle('al', period.to)}`;
  if (period.from !== null) return withArticle('Dal', period.from);
  return `Fino ${withArticle('al', period.to as IsoDate)}`;
}

/* ---------- Interventi ---------- */

export interface ServiceFilters {
  query: string;
  /** Anno 'AAAA' oppure periodo: mai tutti e due (sceglierne uno toglie l'altro). */
  year: string | null;
  period: Period | null;
  category: string | null;
}

export const NO_SERVICE_FILTERS: ServiceFilters = { query: '', year: null, period: null, category: null };

export function serviceFiltersActive(f: ServiceFilters): boolean {
  return searchWords(f.query).length > 0 || f.year !== null || f.period !== null || f.category !== null;
}

/**
 * Gruppo di un intervento nel filtro: il collaudo del serbatoio GPL sta in «Impianto GPL», come nei
 * Costi (22/12/2026, P86). Gli altri hanno il loro.
 */
export function serviceFilterCategory(category: string): string {
  return category === 'serbatoio_gpl' ? 'impianto_gpl' : category;
}

type SearchableService = Pick<ServiceRecord, 'date' | 'category' | 'title' | 'workshop' | 'notes'> & {
  jobNames?: readonly string[];
};

export function filterServices<T extends SearchableService>(
  records: readonly T[],
  f: ServiceFilters,
  categoryLabel: (key: string) => string,
): T[] {
  const words = searchWords(f.query);
  return records.filter(
    (r) =>
      (f.year === null || r.date.startsWith(f.year)) &&
      (f.period === null || inPeriod(r.date, f.period)) &&
      (f.category === null || serviceFilterCategory(r.category) === f.category) &&
      matchesSearch(words, [r.title, r.workshop, r.notes, categoryLabel(r.category), ...(r.jobNames ?? [])]),
  );
}

/**
 * I lavori spuntati che la ricerca ha trovato, da scrivere sotto il risultato ("Comprende: Filtro
 * aria"): quelli che non si leggono già nel titolo e contengono tutte le parole cercate; se
 * nessuno le contiene tutte, quelli che ne contengono almeno una.
 */
export function jobsFound(query: string, title: string, jobNames: readonly string[]): string[] {
  const words = searchWords(query);
  if (words.length === 0) return [];
  const inTitle = normalizeSearch(title);
  // Se la parola cercata si legge già nel titolo, "Comprende" non spiega niente di nuovo.
  if (words.every((w) => inTitle.includes(w))) return [];
  const candidates = jobNames.map((name) => ({ name, n: normalizeSearch(name) })).filter((j) => !inTitle.includes(j.n));
  const all = candidates.filter((j) => words.every((w) => j.n.includes(w)));
  return (all.length > 0 ? all : candidates.filter((j) => words.some((w) => j.n.includes(w)))).map((j) => j.name);
}

/**
 * Il pezzo di nota in cui sta la parola cercata, da scrivere sotto il risultato («Nota: …»). Solo
 * se quella parola non si legge già in quello che la riga mostra (`shown`).
 */
export function noteSnippet(
  query: string,
  notes: string | null,
  shown: readonly (string | null | undefined)[],
  around = 30,
): string | null {
  if (!notes) return null;
  const visible = normalizeSearch(shown.filter((t): t is string => !!t).join('\n'));
  const text = notes.replace(/\s+/g, ' ').trim();
  // normalizeSearch non cambia la lunghezza: le posizioni valgono anche per il testo originale.
  const haystack = normalizeSearch(text);
  const word = searchWords(query).find((w) => !visible.includes(w) && haystack.includes(w));
  if (!word) return null;
  const at = haystack.indexOf(word);
  let start = Math.max(0, at - around);
  let end = Math.min(text.length, at + word.length + around);
  // Le parole ai bordi non si tagliano a metà.
  if (start > 0) {
    const space = text.indexOf(' ', start - 1);
    if (space !== -1 && space < at) start = space + 1;
  }
  if (end < text.length) {
    const space = text.lastIndexOf(' ', end);
    if (space >= at + word.length) end = space;
  }
  return `${start > 0 ? '…' : ''}${text.slice(start, end)}${end < text.length ? '…' : ''}`;
}

/* ---------- Rifornimenti ---------- */

export interface FuelFilters {
  query: string;
  year: string | null;
  fuel: FuelKind | null;
}

export const NO_FUEL_FILTERS: FuelFilters = { query: '', year: null, fuel: null };

export function fuelFiltersActive(f: FuelFilters): boolean {
  return searchWords(f.query).length > 0 || f.year !== null || f.fuel !== null;
}

export function filterFuel<T extends Pick<FuelEntry, 'date' | 'fuel' | 'station' | 'notes'>>(
  entries: readonly T[],
  f: FuelFilters,
): T[] {
  const words = searchWords(f.query);
  return entries.filter(
    (e) =>
      (f.year === null || e.date.startsWith(f.year)) &&
      (f.fuel === null || e.fuel === f.fuel) &&
      matchesSearch(words, [e.station, e.notes]),
  );
}
