/**
 * Costi: categorie del riepilogo, totali per anno e per categoria, percentuali e totali degli
 * ultimi 5 anni (SPEC.md §7.7, S11, P18, CA-19, M-20).
 *
 * - Le voci arrivano da tre fonti: interventi (la loro categoria, data dell'intervento),
 *   rifornimenti (Carburante, data del rifornimento) e scadenze pagate (Assicurazione, Bollo,
 *   Revisione; il serbatoio GPL va in Impianto GPL, "altro" in Altro; data di pagamento).
 * - Contano solo le voci con un importo maggiore di zero: un intervento senza costo conta 0
 *   e non compare nell'elenco.
 * - Somme in centesimi (interi); percentuali in decimi di punto, arrotondate una per una come
 *   farebbe chi le calcola a mano.
 */
import type { IsoDate } from './clock';
import { groupThousands } from './format';
import { FUEL_KIND_LABELS, formatLiters, type FuelKind } from './fuel';
import { ADMIN_LABELS, isTyreType, type AdminType } from './schedule';
import { categoryLabel, isServiceCategory, SERVICE_CATEGORIES, type ServiceCategory } from './service';

export type CostCategory = ServiceCategory | 'carburante' | 'assicurazione' | 'bollo' | 'revisione';
export type CostSource = 'intervento' | 'rifornimento' | 'scadenza';

/** Una spesa: un intervento con costo, un rifornimento o una scadenza pagata. */
export interface CostEntry {
  source: CostSource;
  id: string;
  vehicleId: string;
  date: IsoDate;
  category: CostCategory;
  cents: number;
  /** Testo della voce nell'elenco: titolo dell'intervento, "GPL · 35,12 l", "Assicurazione"… */
  label: string;
}

/**
 * Ordine fisso delle categorie, usato solo a parità di importo. Le categorie dell'utente (v1.1)
 * vengono dopo, in ordine di nome.
 */
export const COST_CATEGORIES: readonly CostCategory[] = [
  'carburante',
  'assicurazione',
  'bollo',
  'revisione',
  ...SERVICE_CATEGORIES.map((c) => c.key),
];

const EXTRA_LABELS: Record<'carburante' | 'assicurazione' | 'bollo' | 'revisione', string> = {
  carburante: 'Carburante',
  assicurazione: ADMIN_LABELS.assicurazione,
  bollo: ADMIN_LABELS.bollo,
  revisione: ADMIN_LABELS.revisione,
};

export function isCostCategory(value: string): value is CostCategory {
  return value in EXTRA_LABELS || isServiceCategory(value);
}

/** Nome di una categoria dei costi. Le schermate passano `labelOf` da `useCategoryInfo`. */
export function costCategoryLabel(category: CostCategory, labelOf: (key: string) => string = categoryLabel): string {
  return category in EXTRA_LABELS ? EXTRA_LABELS[category as keyof typeof EXTRA_LABELS] : labelOf(category);
}

/**
 * Categoria di un intervento: la sua; una sconosciuta (eliminata o di una versione futura) va in Altro.
 * La revisione registrata come intervento va in «Revisione», il collaudo del serbatoio in «Impianto GPL»,
 * come quando si segnavano fatte dalle Scadenze (P82).
 */
export function serviceCostCategory(category: string): CostCategory {
  if (category === 'revisione') return 'revisione';
  if (category === 'serbatoio_gpl') return 'impianto_gpl';
  return isServiceCategory(category) ? category : 'altro';
}

/** Categoria di una scadenza pagata: il serbatoio GPL va in Impianto GPL, "altro" in Altro. */
export function adminCostCategory(type: AdminType): CostCategory {
  if (type === 'serbatoio_gpl') return 'impianto_gpl';
  // Il cambio gomme dal gommista finisce con gli interventi sulle gomme.
  if (isTyreType(type)) return 'gomme';
  return type;
}

/** Testo di un rifornimento nell'elenco: "GPL · 35,12 l". */
export function fuelCostLabel(fuel: FuelKind, litersCl: number): string {
  return `${FUEL_KIND_LABELS[fuel]} · ${formatLiters(litersCl)}`;
}

export function entryYear(entry: Pick<CostEntry, 'date'>): number {
  return Number(entry.date.slice(0, 4));
}

/** Percentuale in decimi di punto: 1.200 € su 2.362 € → 508 (= 50,8 %). Totale zero → 0. */
export function percentTenths(part: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((part * 1000) / total);
}

/** 508 → "50,8 %". */
export function formatPercent(tenths: number): string {
  return `${groupThousands(Math.trunc(tenths / 10))},${Math.abs(tenths % 10)} %`;
}

/** Importo arrotondato all'euro, per le etichette del grafico: 123450 → "1.235 €". */
export function formatEuroRounded(cents: number): string {
  return `${groupThousands(Math.round(cents / 100))} €`;
}

export interface CategoryTotal {
  category: CostCategory;
  cents: number;
  count: number;
  /** Quota sul totale dell'anno, in decimi di punto. */
  percentTenths: number;
}

export interface YearCosts {
  year: number;
  totalCents: number;
  count: number;
  /** Dalla categoria con l'importo più alto. */
  categories: CategoryTotal[];
}

const counted = (entry: CostEntry) => entry.cents > 0;

/** Totale dell'anno e per categoria, dalla categoria più cara. */
export function yearCosts(entries: readonly CostEntry[], year: number): YearCosts {
  const byCategory = new Map<CostCategory, { cents: number; count: number }>();
  let totalCents = 0;
  let count = 0;
  for (const entry of entries) {
    if (!counted(entry) || entryYear(entry) !== year) continue;
    const current = byCategory.get(entry.category) ?? { cents: 0, count: 0 };
    current.cents += entry.cents;
    current.count += 1;
    byCategory.set(entry.category, current);
    totalCents += entry.cents;
    count += 1;
  }
  const order = (c: CostCategory) => {
    const index = COST_CATEGORIES.indexOf(c);
    return index >= 0 ? index : COST_CATEGORIES.length;
  };
  const categories = [...byCategory.entries()]
    .map(([category, t]) => ({ category, cents: t.cents, count: t.count, percentTenths: percentTenths(t.cents, totalCents) }))
    .sort(
      (a, b) =>
        b.cents - a.cents ||
        order(a.category) - order(b.category) ||
        costCategoryLabel(a.category).localeCompare(costCategoryLabel(b.category), 'it'),
    );
  return { year, totalCents, count, categories };
}

/** Totali degli anni che finiscono con `lastYear` (di solito 5), dal più vecchio. */
export function yearTotals(entries: readonly CostEntry[], lastYear: number, count = 5): { year: number; cents: number }[] {
  const years = Array.from({ length: count }, (_, i) => lastYear - count + 1 + i);
  const totals = new Map<number, number>(years.map((y) => [y, 0]));
  for (const entry of entries) {
    const y = entryYear(entry);
    if (counted(entry) && totals.has(y)) totals.set(y, (totals.get(y) ?? 0) + entry.cents);
  }
  return years.map((year) => ({ year, cents: totals.get(year) ?? 0 }));
}

/**
 * Anni consultabili con le frecce: dal primo anno con una spesa (o da quest'anno, se non ce
 * ne sono) fino a quest'anno, o fino all'ultimo anno con una spesa se è più avanti.
 */
export function costYearRange(entries: readonly CostEntry[], currentYear: number): { first: number; last: number } {
  let first = currentYear;
  let last = currentYear;
  for (const entry of entries) {
    if (!counted(entry)) continue;
    const y = entryYear(entry);
    if (y < first) first = y;
    if (y > last) last = y;
  }
  return { first, last };
}

/**
 * Ultimo anno del grafico degli ultimi `count` anni (v1.5): l'ultimo anno consultabile, così
 * le colonne restano ferme quando se ne tocca una. Se l'anno scelto è più vecchio (con le
 * frecce), il grafico finisce con quello, perché sia sempre visibile.
 */
export function chartLastYear(selected: number, range: { first: number; last: number }, count = 5): number {
  return selected > range.last - count ? range.last : selected;
}

export function clampYear(year: number, range: { first: number; last: number }): number {
  return Math.min(Math.max(year, range.first), range.last);
}

/** Voci di una categoria in un anno, dalla più recente. */
export function categoryEntries(entries: readonly CostEntry[], year: number, category: CostCategory): CostEntry[] {
  return entries
    .filter((e) => counted(e) && entryYear(e) === year && e.category === category)
    .sort((a, b) => (a.date === b.date ? b.cents - a.cents : a.date < b.date ? 1 : -1));
}

/**
 * Confronto con l'anno prima (v1.6, SPEC.md P79). Per l'anno di oggi si confronta lo stesso
 * periodo (dal 1° gennaio a oggi, contro lo stesso giorno dell'anno prima; il 29/02 vale come
 * 28/02 perché "02-29" ≥ ogni giorno di febbraio), per gli altri anni l'anno intero.
 */
export interface YearComparison {
  previousYear: number;
  /** Spesa dell'anno (fino a oggi, se è l'anno in corso). */
  currentCents: number;
  /** Spesa dell'anno prima, nello stesso periodo. */
  previousCents: number;
  /** Differenza in punti percentuali, arrotondata: −12 = 12% in meno. */
  percent: number;
  /** true se si confronta solo dal 1° gennaio a oggi. */
  samePeriod: boolean;
}

/** "MM-GG" fino a cui contare, o null per l'anno intero. */
export function comparisonCutoff(year: number, todayIso: IsoDate): string | null {
  return Number(todayIso.slice(0, 4)) === year ? todayIso.slice(5) : null;
}

function comparison(currentCents: number, previousCents: number, year: number, samePeriod: boolean): YearComparison | null {
  if (previousCents <= 0) return null;
  return {
    previousYear: year - 1,
    currentCents,
    previousCents,
    percent: Math.round(((currentCents - previousCents) * 100) / previousCents),
    samePeriod,
  };
}

/**
 * Confronto del totale e di ogni gruppo con l'anno prima. null (o un gruppo assente) quando
 * l'anno prima non ci sono spese: in quel caso non si scrive niente.
 */
export function compareWithPreviousYear(
  entries: readonly CostEntry[],
  year: number,
  todayIso: IsoDate,
): { total: YearComparison | null; byCategory: Map<CostCategory, YearComparison> } {
  const cutoff = comparisonCutoff(year, todayIso);
  const inPeriod = (entry: CostEntry) => cutoff === null || entry.date.slice(5) <= cutoff;
  const current = new Map<CostCategory, number>();
  const previous = new Map<CostCategory, number>();
  let currentTotal = 0;
  let previousTotal = 0;
  for (const entry of entries) {
    if (!counted(entry) || !inPeriod(entry)) continue;
    const y = entryYear(entry);
    if (y === year) {
      current.set(entry.category, (current.get(entry.category) ?? 0) + entry.cents);
      currentTotal += entry.cents;
    } else if (y === year - 1) {
      previous.set(entry.category, (previous.get(entry.category) ?? 0) + entry.cents);
      previousTotal += entry.cents;
    }
  }
  const samePeriod = cutoff !== null;
  const byCategory = new Map<CostCategory, YearComparison>();
  for (const [category, cents] of current) {
    const c = comparison(cents, previous.get(category) ?? 0, year, samePeriod);
    if (c) byCategory.set(category, c);
  }
  return { total: comparison(currentTotal, previousTotal, year, samePeriod), byCategory };
}

/**
 * "▼ 12% in meno del 2025", "▲ 8% in più del 2025", "= come il 2025".
 * Da almeno il doppio in su si dice quante volte (v1.6, scelta dell'utente): "▲ 2,5 volte il 2025",
 * "▲ 90 volte il 2025" invece di "▲ 8.878% in più", che con una spesa piccola l'anno prima non dice niente.
 */
export function formatComparison(c: Pick<YearComparison, 'percent' | 'previousYear'>): string {
  if (c.percent === 0) return `= come il ${c.previousYear}`;
  if (c.percent < 0) return `▼ ${groupThousands(-c.percent)}% in meno del ${c.previousYear}`;
  if (c.percent < 100) return `▲ ${c.percent}% in più del ${c.previousYear}`;
  const times = (c.percent + 100) / 100;
  const text = times < 10 ? (Math.round(times * 10) / 10).toString().replace('.', ',') : groupThousands(Math.round(times));
  return `▲ ${text} volte il ${c.previousYear}`;
}

/** "stesso periodo: 1.410 €" (l'anno è già nel confronto accanto) o "2025: 2.380 €". */
export function formatComparisonBase(c: YearComparison): string {
  return c.samePeriod
    ? `stesso periodo: ${formatEuroRounded(c.previousCents)}`
    : `${c.previousYear}: ${formatEuroRounded(c.previousCents)}`;
}
