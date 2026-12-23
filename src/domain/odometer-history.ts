/**
 * Storico dei km (SPEC.md §4.2, «Storico dei km», decisa il 20/12/2026): solo calcoli.
 *
 * - Km per mese: tra due letture vicine i km si dividono in parti uguali per giorno; ogni mese
 *   somma i giorni che gli toccano. Prima della prima lettura e dopo l'ultima non si stima niente.
 *   Le letture «Da controllare» non si contano; se i km scendono comunque, quel tratto vale 0 e il
 *   conto riparte dai km più alti già visti. Km per anno = somma dei suoi mesi.
 * - «Da controllare»: una lettura più bassa di una lettura precedente, oppure più di
 *   SUSPICIOUS_KM_PER_DAY km al giorno rispetto alla lettura più alta prima di lei (la stessa soglia
 *   di «Aggiorna km»), se l'utente non l'ha confermato con «Sì, sono giusti» (P86).
 * - Grafico: le letture di un periodo (tutto, ultimo anno, ultimi 6 mesi), al massimo
 *   MAX_CHART_POINTS punti (le letture «Da controllare» restano sempre).
 */
import type { IsoDate } from './clock';
import { groupThousands, withArticle } from './format';
import { sortReadings, SUSPICIOUS_KM_PER_DAY, type Reading } from './odometer';
import { daysBetween, lastDayOfMonth, plusDays, plusMonths } from './schedule';

/* ---------- Km per mese e per anno ---------- */

export interface MonthKm {
  /** 'AAAA-MM' */
  month: string;
  km: number;
}

export interface YearKm {
  year: string;
  km: number;
  /** Dal mese più recente al più vecchio. */
  months: MonthKm[];
}

const monthOf = (date: IsoDate) => date.slice(0, 7);

/** Km fatti per mese, arrotondati, dal mese della prima lettura a quello dell'ultima. */
export function kmByMonth(readings: readonly Reading[]): MonthKm[] {
  // Le letture «Da controllare» non contano: una cifra sbagliata non deve spostare i km tra i mesi.
  const toCheck = readingsToCheck(readings);
  const sorted = sortReadings(readings.filter((r) => !toCheck.has(r.id)));
  if (sorted.length < 2) return [];
  const raw = new Map<string, number>();
  const add = (month: string, km: number) => raw.set(month, (raw.get(month) ?? 0) + km);

  let top = sorted[0].km;
  for (let i = 1; i < sorted.length; i++) {
    const a = sorted[i - 1];
    const b = sorted[i];
    const delta = Math.max(0, b.km - top);
    top = Math.max(top, b.km);
    if (delta === 0) continue;
    const total = daysBetween(a.date, b.date);
    if (total <= 0) {
      add(monthOf(b.date), delta);
      continue;
    }
    // Giorni da a (escluso) a b (compreso), spezzati alla fine di ogni mese.
    let cursor = a.date;
    while (cursor < b.date) {
      // Il mese del giorno dopo `cursor` (se `cursor` è l'ultimo del mese, è già il mese seguente).
      const end = lastDayOfMonth(plusDays(cursor, 1));
      const segmentEnd = end < b.date ? end : b.date;
      const days = daysBetween(cursor, segmentEnd);
      add(monthOf(segmentEnd), (delta * days) / total);
      cursor = segmentEnd;
    }
  }

  const months: MonthKm[] = [];
  const last = monthOf(sorted[sorted.length - 1].date);
  for (let m = monthOf(sorted[0].date); m <= last; m = plusMonths(`${m}-01`, 1).slice(0, 7)) {
    months.push({ month: m, km: raw.get(m) ?? 0 });
  }
  return roundKeepingTotal(months);
}

/**
 * Arrotonda i km dei mesi in modo che la somma resti uguale al totale arrotondato
 * (altrimenti «2026 ≈ 8.400 km» e i suoi mesi potrebbero non tornare di qualche km).
 */
function roundKeepingTotal(months: MonthKm[]): MonthKm[] {
  let carried = 0;
  let shown = 0;
  return months.map((m) => {
    carried += m.km;
    const km = Math.round(carried) - shown;
    shown += km;
    return { month: m.month, km };
  });
}

/** Km per anno, dal più recente, ciascuno con i suoi mesi (dal più recente). */
export function kmByYear(readings: readonly Reading[]): YearKm[] {
  const byYear = new Map<string, MonthKm[]>();
  for (const m of kmByMonth(readings)) {
    const year = m.month.slice(0, 4);
    byYear.set(year, [...(byYear.get(year) ?? []), m]);
  }
  return [...byYear.entries()]
    .map(([year, months]) => ({
      year,
      km: months.reduce((sum, m) => sum + m.km, 0),
      months: [...months].reverse(),
    }))
    .sort((a, b) => (a.year < b.year ? 1 : -1));
}

/* ---------- Letture «Da controllare» ---------- */

/** Motivo per cui una lettura è «Da controllare», per id. Le letture normali non ci sono. */
export function readingsToCheck(readings: readonly Reading[]): Map<string, string> {
  const sorted = sortReadings(readings);
  const flags = new Map<string, string>();
  let highest: Reading | null = null;
  for (const r of sorted) {
    let jump = false;
    if (highest && r.km < highest.km) {
      flags.set(r.id, `più bassa della lettura ${withArticle('del', highest.date)}`);
    } else if (highest) {
      // Il salto si misura dalla lettura più alta vista finora: dopo una lettura troppo bassa,
      // quella giusta che segue non deve sembrare un salto.
      const previous = highest;
      const days = Math.max(1, daysBetween(previous.date, r.date));
      const perDay = (r.km - previous.km) / days;
      if (perDay > SUSPICIOUS_KM_PER_DAY && r.confirmed !== true) {
        flags.set(r.id, `${groupThousands(Math.round(perDay))} km al giorno ${withArticle('dal', previous.date)}`);
        jump = true;
      }
    }
    // Un salto non confermato non diventa il riferimento: altrimenti tutte le letture giuste dopo sembrerebbero più basse.
    if (!jump && (!highest || r.km >= highest.km)) highest = r;
  }
  return flags;
}

/* ---------- Grafico ---------- */

export type ChartRange = 'tutto' | 'anno' | 'sei_mesi';

export const MAX_CHART_POINTS = 120;

/** Le letture da disegnare nel periodo scelto (fino a oggi), in ordine di data. */
export function chartReadings<T extends Reading>(
  readings: readonly T[],
  range: ChartRange,
  today: IsoDate,
  keep: ReadonlySet<string> = new Set(),
): T[] {
  const from = range === 'anno' ? plusMonths(today, -12) : range === 'sei_mesi' ? plusMonths(today, -6) : null;
  const inRange = sortReadings(readings).filter((r) => from === null || r.date >= from);
  if (inRange.length <= MAX_CHART_POINTS) return inRange;
  // Troppe letture: se ne tiene una ogni `step`, più la prima, l'ultima e quelle da controllare.
  const step = Math.ceil(inRange.length / MAX_CHART_POINTS);
  return inRange.filter((r, i) => i % step === 0 || i === inRange.length - 1 || keep.has(r.id));
}
