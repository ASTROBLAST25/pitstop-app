/**
 * «Spesa prevista» nei Costi (SPEC.md §4.2 e §7.7, P91): quanto si spenderà da oggi in avanti,
 * nei prossimi 12 mesi o fino al 31 dicembre.
 *
 * - Ogni voce ha l'ultimo prezzo pagato per quell'auto; senza un prezzo è «importo non noto» e non
 *   entra nel totale.
 * - Una voce che cade più volte nel periodo conta ogni volta. Quella già scaduta conta una volta
 *   sola, in cima, anche se è scaduta da anni; poi si prosegue con le date da oggi in avanti.
 * - Un intervento con più lavori e un costo solo non dice il prezzo del singolo lavoro: si cerca un
 *   intervento più vecchio con quel lavoro da solo. Il tagliando con i suoi pezzi è un lavoro solo.
 * - Carburante: la spesa degli ultimi 12 mesi in proporzione ai giorni del periodo; servono almeno
 *   3 mesi di rifornimenti.
 *
 * Solo calcoli: i dati arrivano da src/db/forecast.ts.
 */
import type { IsoDate } from './clock';
import { formatDate } from './format';
import { daysBetween, minusDays, plusDays, plusMonths, proposeNextDue, type AdminType, type PlanRule } from './schedule';
import { categoryLabel } from './service';

export type ForecastPeriod = 'mesi12' | 'anno';

/** Mesi di rifornimenti che servono per stimare il carburante. */
export const FUEL_MIN_MONTHS = 3;
/** Oltre questi giorni una stima a km non serve (e la data uscirebbe dal calendario). */
const MAX_ESTIMATE_DAYS = 36_500;

/** L'ultimo giorno del periodo, compreso. */
export function forecastEnd(period: ForecastPeriod, today: IsoDate): IsoDate {
  return period === 'anno' ? `${today.slice(0, 4)}-12-31` : minusDays(plusMonths(today, 12), 1);
}

/* ---------- Le date ---------- */

/**
 * Come sta la prima volta di una voce: 'scaduta'; 'probabile' = i km forse sono già raggiunti;
 * 'futura' = da oggi in avanti, anche senza una data (un lavoro a km senza la media dei km).
 */
export type FirstState = 'scaduta' | 'probabile' | 'futura';

export interface ForecastSource {
  id: string;
  vehicleId: string;
  /** null = importo non noto. */
  cents: number | null;
  first: { state: FirstState; date: IsoDate | null; estimated: boolean };
  /** La volta dopo, se quella prima si fa il giorno `done` (`due` = quando scadeva); null = non si ripete. */
  next: (due: IsoDate, done: IsoDate) => IsoDate | null;
  /** Le volte dopo la prima sono stime (lavori) e non date certe (bollo, assicurazione). */
  nextEstimated: boolean;
}

export interface ForecastItem<T extends ForecastSource = ForecastSource> {
  source: T;
  state: FirstState;
  /** null solo per una voce già scaduta a km, che non ha una data. */
  date: IsoDate | null;
  estimated: boolean;
}

/** La volta dopo di un lavoro a km o a tempo: quella che arriva prima. */
export function planNext(rule: PlanRule, kmPerDay: number | null): (due: IsoDate, done: IsoDate) => IsoDate | null {
  return (_due, done) => {
    const dates: IsoDate[] = [];
    if (rule.intervalMonths !== null) dates.push(plusMonths(done, rule.intervalMonths));
    if (rule.intervalKm !== null && kmPerDay !== null && kmPerDay > 0) {
      const days = Math.max(1, Math.ceil(rule.intervalKm / kmPerDay));
      if (days <= MAX_ESTIMATE_DAYS) dates.push(plusDays(done, days));
    }
    return dates.sort()[0] ?? null;
  };
}

/** La volta dopo di una scadenza, con le regole di «Segna come pagata» (schedule.ts, proposeNextDue). */
export function adminNext(type: AdminType, recurrenceMonths: number | null): (due: IsoDate, done: IsoDate) => IsoDate | null {
  return (due, done) => proposeNextDue(type, due, done, recurrenceMonths);
}

/** Tutte le volte che una voce cade da oggi a `end`, compresa quella già scaduta. */
export function occurrences<T extends ForecastSource>(source: T, today: IsoDate, end: IsoDate): ForecastItem<T>[] {
  const { first } = source;
  const items: ForecastItem<T>[] = [];
  let due: IsoDate;
  if (first.state === 'futura') {
    if (first.date === null || first.date > end) return [];
    items.push({ source, state: 'futura', date: first.date, estimated: first.estimated });
    due = first.date;
  } else {
    // Scaduta per i km raggiunti: la data che resta è quella a tempo, più avanti, e qui non vale.
    const date = first.date !== null && first.date <= today ? first.date : null;
    items.push({ source, state: first.state, date, estimated: false });
    due = date ?? today;
  }
  for (;;) {
    const next = source.next(due, due > today ? due : today);
    if (next === null || next <= due || next > end) return items;
    // Le volte saltate prima di oggi non contano: di già scaduta ce n'è una sola.
    if (next >= today) items.push({ source, state: 'futura', date: next, estimated: source.nextEstimated });
    due = next;
  }
}

/* ---------- I prezzi ---------- */

/** Un intervento con un costo e i lavori (scadenze) che ha fatto ripartire. */
export interface PricedService {
  date: IsoDate;
  category: string;
  title: string;
  cents: number;
  plans: readonly { id: string; name: string; category: string }[];
}

/** Una scadenza pagata o fatta, con l'importo se c'è. */
export interface PaidDeadline {
  type: AdminType;
  title: string | null;
  doneDate: IsoDate;
  cents: number | null;
}

interface Price {
  date: IsoDate;
  cents: number;
}

function latest(prices: readonly Price[]): number | null {
  let best: Price | null = null;
  for (const price of prices) if (price.cents > 0 && (best === null || price.date > best.date)) best = price;
  return best?.cents ?? null;
}

/** Il titolo si scrive da solo, con i lavori separati da « + » (domain/jobs.ts, summarizeJobs). */
const titleParts = (title: string) => title.split(' + ');

/** L'ultimo prezzo di un lavoro a sé: un intervento con quel lavoro e nient'altro. */
export function planPrice(planId: string, services: readonly PricedService[]): number | null {
  return latest(
    services.filter(
      (s) =>
        s.plans.length === 1 &&
        s.plans[0].id === planId &&
        (titleParts(s.title).length === 1 || s.title === s.plans[0].name),
    ),
  );
}

/**
 * L'ultimo prezzo del tagliando: un intervento con il tagliando e, al massimo, i suoi pezzi
 * (`memberIds`). Con altri lavori insieme il prezzo non è solo del tagliando.
 */
export function tagliandoPrice(headId: string, memberIds: ReadonlySet<string>, services: readonly PricedService[]): number | null {
  return latest(
    services.filter((s) => {
      if (!s.plans.some((p) => p.id === headId)) return false;
      if (!s.plans.every((p) => p.id === headId || memberIds.has(p.id))) return false;
      // Nel titolo, dopo «Tagliando», possono esserci solo i suoi pezzi («Tagliando + Pastiglie freni»). Con
      // tre o più pezzi dello stesso gruppo c'è il nome del gruppo («Tagliando + Freni», domain/jobs.ts). Un
      // titolo tagliato con «…» non dice se c'erano altri lavori: non vale.
      const names = new Set(s.plans.map((p) => p.name));
      for (const p of s.plans) {
        if (s.plans.filter((o) => o.category === p.category).length >= 3) names.add(categoryLabel(p.category));
      }
      return titleParts(s.title).every((part, i) => i === 0 || names.has(part));
    }),
  );
}

/** La categoria dell'intervento che può chiudere una scadenza al posto di «Segna come fatta». */
function closingCategory(type: AdminType): string | null {
  if (type === 'revisione' || type === 'serbatoio_gpl') return type;
  return type === 'gomme_invernali' || type === 'gomme_estive' ? 'gomme' : null;
}

/**
 * L'ultimo prezzo di una scadenza: dall'importo segnato, o dall'intervento che l'ha chiusa (revisione e
 * serbatoio GPL, P82; gomme, P44): vale il più recente. L'intervento delle gomme si riconosce dal giorno:
 * «Gomme» può essere anche l'acquisto di gomme nuove, che non è il cambio di stagione.
 */
export function deadlinePrice(
  deadline: { type: AdminType; title: string | null },
  paid: readonly PaidDeadline[],
  services: readonly PricedService[],
): number | null {
  const same = paid.filter((p) => p.type === deadline.type && (deadline.type !== 'altro' || p.title === deadline.title));
  const prices: Price[] = same.flatMap((p) => (p.cents !== null ? [{ date: p.doneDate, cents: p.cents }] : []));
  const category = closingCategory(deadline.type);
  if (category !== null) {
    const days = new Set(same.map((p) => p.doneDate));
    for (const s of services) {
      if (s.category !== category || titleParts(s.title).length > 1) continue;
      if (category === 'gomme' && !days.has(s.date)) continue;
      prices.push({ date: s.date, cents: s.cents });
    }
  }
  return latest(prices);
}

/* ---------- Il carburante ---------- */

/** La spesa di carburante in `days` giorni, o null se i rifornimenti non bastano per dirlo. */
export function fuelForecast(entries: readonly { date: IsoDate; cents: number }[], today: IsoDate, days: number): number | null {
  const yearAgo = plusMonths(today, -12);
  const past = entries.filter((e) => e.date <= today);
  const recent = past.filter((e) => e.date > yearAgo);
  if (recent.length === 0) return null;
  const firstDate = past.reduce((d, e) => (e.date < d ? e.date : d), today);
  if (plusMonths(firstDate, FUEL_MIN_MONTHS) > today) return null;
  // Con meno di un anno di rifornimenti, la media è sui giorni che ci sono.
  const from = firstDate > yearAgo ? firstDate : yearAgo;
  const total = recent.reduce((sum, e) => sum + e.cents, 0);
  return Math.round((total * days) / daysBetween(from, today));
}

/* ---------- Tutto insieme ---------- */

export interface ForecastVehicle<T extends ForecastSource = ForecastSource> {
  id: string;
  sources: readonly T[];
  fuel: readonly { date: IsoDate; cents: number }[];
  /** true per le auto «Altro» (metano, elettrico): il registro non c'è, quindi il carburante non manca. */
  noFuelLog?: boolean;
}

export interface Forecast<T extends ForecastSource = ForecastSource> {
  end: IsoDate;
  /** Prima le già scadute, poi per data. Senza il carburante. */
  items: ForecastItem<T>[];
  /** Il carburante di tutte le auto: null se non si sa di nessuna. */
  fuelCents: number | null;
  /** Le auto di cui non si sa il carburante. */
  fuelUnknown: string[];
  /** Le auto di cui si sa: con `fuelUnknown` sono quelle per cui il carburante conta. */
  fuelKnown: number;
  totalCents: number;
  /**
   * Quante spese non entrano nel totale perché non si sa il prezzo: ognuna una volta, anche se si
   * ripete (P102). Il carburante conta per auto. Zero se non c'è ancora niente da calcolare.
   */
  unknownCount: number;
  /** «circa … al mese»: solo per i 12 mesi. */
  monthlyCents: number | null;
  /** Lavori a km di cui non si sa quando toccano: manca la media dei km. */
  withoutEstimate: number;
}

const STATE_ORDER: Record<FirstState, number> = { scaduta: 0, probabile: 1, futura: 2 };

function compareItems(a: ForecastItem, b: ForecastItem): number {
  if (a.state !== b.state) return STATE_ORDER[a.state] - STATE_ORDER[b.state];
  if (a.date === b.date) return 0;
  if (a.date === null) return -1;
  if (b.date === null) return 1;
  return a.date < b.date ? -1 : 1;
}

export function buildForecast<T extends ForecastSource>(
  vehicles: readonly ForecastVehicle<T>[],
  period: ForecastPeriod,
  today: IsoDate,
): Forecast<T> {
  const end = forecastEnd(period, today);
  const days = daysBetween(today, end) + 1;
  const sources = vehicles.flatMap((v) => v.sources);
  const items = sources.flatMap((s) => occurrences(s, today, end)).sort(compareItems);

  let fuelCents: number | null = null;
  const fuelUnknown: string[] = [];
  let fuelKnown = 0;
  for (const v of vehicles) {
    const cents = fuelForecast(v.fuel, today, days);
    if (cents === null) {
      if (!v.noFuelLog) fuelUnknown.push(v.id);
    } else {
      fuelCents = (fuelCents ?? 0) + cents;
      fuelKnown += 1;
    }
  }

  const unknownIds = new Set(items.filter((i) => i.source.cents === null).map((i) => i.source.id));
  const totalCents = items.reduce((sum, i) => sum + (i.source.cents ?? 0), 0) + (fuelCents ?? 0);
  return {
    end,
    items,
    fuelCents,
    fuelUnknown,
    fuelKnown,
    totalCents,
    unknownCount: items.length === 0 && fuelCents === null ? 0 : unknownIds.size + fuelUnknown.length,
    monthlyCents: period === 'mesi12' ? Math.round(totalCents / 12) : null,
    withoutEstimate: sources.filter((s) => s.first.state === 'futura' && s.first.date === null).length,
  };
}

/** Quando cade una voce: "già scaduta · 05/12/2026", "forse già raggiunto", "14/03/2027 (stimata)". */
export function forecastWhen(item: Pick<ForecastItem, 'state' | 'date' | 'estimated'>, feminine: boolean): string {
  const late = item.state === 'scaduta' ? `già ${feminine ? 'scaduta' : 'scaduto'}` : item.state === 'probabile' ? 'forse già raggiunto' : null;
  if (item.date === null) return late ?? '';
  const date = item.estimated ? `${formatDate(item.date)} (stimata)` : formatDate(item.date);
  return late ? `${late} · ${date}` : date;
}

/**
 * Quello che non entra nel totale: «Mancano 3 voci con importo non noto e 2 voci senza data» (P102).
 * Null se c'è tutto.
 */
export function missingText(unknown: number, undated: number): string | null {
  if (unknown + undated === 0) return null;
  const parts = [
    ...(unknown > 0 ? [`${voices(unknown)} con importo non noto`] : []),
    ...(undated > 0 ? [`${voices(undated)} senza data`] : []),
  ];
  return `${unknown + undated === 1 ? 'Manca' : 'Mancano'} ${parts.join(' e ')}`;
}

function voices(count: number): string {
  return count === 1 ? '1 voce' : `${count} voci`;
}

/** La scritta quando non si conosce nessun prezzo. */
export const NO_PRICES = 'Non ho ancora prezzi per calcolarla';
