/**
 * «Il tuo anno con l'auto» (v1.6, SPEC.md P79): il riepilogo di un anno, per un'auto o per tutti
 * i veicoli (archiviati compresi), come la scelta «Spese di» dei Costi. Solo calcoli.
 *
 * - Km fatti: ultima lettura dell'anno meno i km al 1° gennaio. I km al 1° gennaio si stimano
 *   in proporzione tra l'ultima lettura prima dell'anno e la prima dell'anno (così una lettura
 *   di anni prima non fa contare anche i km degli anni in mezzo); senza letture prima dell'anno
 *   si parte dalla prima dell'anno. Senza almeno due dati, o con km che non crescono, la riga
 *   non c'è. Per tutti i veicoli si sommano i km delle auto per cui si possono calcolare.
 * - Consumo medio: solo per un'auto (mescolare auto diverse non ha senso), per carburante,
 *   come nei Rifornimenti (tratti tra due pieni che finiscono nell'anno), con la nota delle bifuel.
 * - Distributore più usato: il nome con più rifornimenti nell'anno (stesso nome scritto in modi
 *   diversi = stesso distributore), come l'hai scritto l'ultima volta; a parità, il più recente.
 * - Interventi fatti: tutti quelli dell'anno, anche senza costo.
 * - Confronto: come sotto il totale dei Costi (stesso periodo se è l'anno in corso).
 */
import type { IsoDate } from './clock';
import {
  compareWithPreviousYear,
  entryYear,
  yearCosts,
  type CategoryTotal,
  type CostEntry,
  type YearComparison,
} from './costs';
import {
  compareFuelEntries,
  consumptionNote,
  consumptionSegments,
  stationKey,
  yearConsumption,
  type Consumption,
  type ConsumptionEntry,
  type FuelKind,
} from './fuel';
import { sortReadings, type Reading } from './odometer';
import { daysBetween } from './schedule';
import type { FuelType } from './vehicle';

export const MONTH_NAMES = [
  'gennaio',
  'febbraio',
  'marzo',
  'aprile',
  'maggio',
  'giugno',
  'luglio',
  'agosto',
  'settembre',
  'ottobre',
  'novembre',
  'dicembre',
] as const;

export type RecapFuelEntry = ConsumptionEntry & { vehicleId: string; totalCents: number; station: string | null };

export interface RecapVehicle {
  id: string;
  fuelType: FuelType;
  readings: readonly Reading[];
}

export interface YearRecapInput {
  year: number;
  /** Oggi (la data dell'app): serve al confronto dell'anno in corso. */
  today: IsoDate;
  /** Un'auto sola (consumo medio compreso) o tutti i veicoli. */
  single: boolean;
  vehicles: readonly RecapVehicle[];
  costs: readonly CostEntry[];
  fuel: readonly RecapFuelEntry[];
  /** Date degli interventi (anche senza costo). */
  serviceDates: readonly IsoDate[];
}

export interface YearRecap {
  year: number;
  /** null se non si possono calcolare. */
  kmDriven: number | null;
  totalCents: number;
  fuelCount: number;
  fuelLitersCl: number;
  /** Mese più caro (1–12), null senza spese. */
  topMonth: { month: number; cents: number } | null;
  topCategory: CategoryTotal | null;
  /** Vuoto per tutti i veicoli o senza tratti tra due pieni. */
  consumption: { fuel: FuelKind; consumption: Consumption; note: string | null }[];
  station: { name: string; count: number } | null;
  serviceCount: number;
  comparison: YearComparison | null;
  /** false se nell'anno non c'è niente (né spese, né rifornimenti, né interventi, né km). */
  hasData: boolean;
}

const inYear = (date: IsoDate, year: number) => date.startsWith(`${year}-`);

/** Km fatti da un'auto nell'anno, o null se non si possono calcolare. */
export function kmDrivenInYear(readings: readonly Reading[], year: number): number | null {
  const sorted = sortReadings(readings);
  const start = `${year}-01-01`;
  const within = sorted.filter((r) => inYear(r.date, year));
  if (within.length === 0) return null;
  const first = within[0];
  const last = within[within.length - 1];
  const before = sorted.filter((r) => r.date < start).pop();
  let startKm: number;
  if (before) {
    const span = daysBetween(before.date, first.date);
    const part = daysBetween(before.date, start);
    startKm = span > 0 ? before.km + Math.round(((first.km - before.km) * part) / span) : before.km;
  } else {
    if (within.length < 2) return null;
    startKm = first.km;
  }
  const km = last.km - startKm;
  return km > 0 ? km : null;
}

/** Il distributore con più rifornimenti nell'anno. */
function topStation(entries: readonly RecapFuelEntry[]): { name: string; count: number } | null {
  const groups = new Map<string, RecapFuelEntry[]>();
  for (const e of entries) {
    if (e.station === null) continue;
    const key = stationKey(e.station);
    if (key === '') continue;
    groups.set(key, [...(groups.get(key) ?? []), e]);
  }
  let best: { name: string; count: number; latest: RecapFuelEntry } | null = null;
  for (const list of groups.values()) {
    const latest = [...list].sort(compareFuelEntries)[list.length - 1];
    if (best === null || list.length > best.count || (list.length === best.count && compareFuelEntries(latest, best.latest) > 0)) {
      best = { name: (latest.station ?? '').trim(), count: list.length, latest };
    }
  }
  return best ? { name: best.name, count: best.count } : null;
}

export function yearRecap(input: YearRecapInput): YearRecap {
  const { year } = input;
  const costs = yearCosts(input.costs, year);

  const months = new Map<number, number>();
  for (const entry of input.costs) {
    if (entry.cents <= 0 || entryYear(entry) !== year) continue;
    const month = Number(entry.date.slice(5, 7));
    months.set(month, (months.get(month) ?? 0) + entry.cents);
  }
  let topMonth: YearRecap['topMonth'] = null;
  for (const [month, cents] of months) {
    if (topMonth === null || cents > topMonth.cents || (cents === topMonth.cents && month < topMonth.month)) {
      topMonth = { month, cents };
    }
  }

  const fuelInYear = input.fuel.filter((e) => inYear(e.date, year));

  let kmDriven: number | null = null;
  for (const vehicle of input.vehicles) {
    const km = kmDrivenInYear(vehicle.readings, year);
    if (km !== null) kmDriven = (kmDriven ?? 0) + km;
  }

  const single = input.single && input.vehicles.length === 1 ? input.vehicles[0] : null;
  const consumption = single
    ? yearConsumption(consumptionSegments(input.fuel.filter((e) => e.vehicleId === single.id)), String(year)).map(
        (c) => ({ ...c, note: consumptionNote(single.fuelType, c.fuel) }),
      )
    : [];

  const serviceCount = input.serviceDates.filter((d) => inYear(d, year)).length;
  const fuelLitersCl = fuelInYear.reduce((sum, e) => sum + e.litersCl, 0);

  return {
    year,
    kmDriven,
    totalCents: costs.totalCents,
    fuelCount: fuelInYear.length,
    fuelLitersCl,
    topMonth,
    topCategory: costs.categories[0] ?? null,
    consumption,
    station: topStation(fuelInYear),
    serviceCount,
    comparison: compareWithPreviousYear(input.costs, year, input.today).total,
    hasData: costs.count > 0 || fuelInYear.length > 0 || serviceCount > 0 || kmDriven !== null,
  };
}
