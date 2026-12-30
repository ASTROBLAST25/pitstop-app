/**
 * Andamento dei consumi (P111): i punti del grafico e l'avviso «Consumi più del solito».
 *
 * L'avviso confronta gli ultimi 3 pieni con gli stessi mesi dell'anno prima (l'inverno con l'inverno);
 * se lì i pieni sono pochi, con i 12 mesi precedenti. Compare da +15% di litri per 100 km.
 * Per le auto a GPL non c'è (scelta dell'utente): l'app non sa quanti km si fanno a gas e quanti a
 * benzina, e un cambio di abitudini sembrerebbe un guasto. Non si salva niente di calcolato: si
 * ricorda solo il giorno dell'ultimo pieno visto con «Ho capito».
 */
import type { IsoDate } from './clock';
import { groupThousands } from './format';
import {
  compareFuelEntries,
  consumptionSegments,
  fuelKindsFor,
  inLastTwelveMonths,
  KM_PER_LITER_MAX,
  KM_PER_LITER_MIN,
  kmPerLiterTenths,
  litersPer100Tenths,
  oneDecimal,
  totalConsumption,
  valueRange,
  type Consumption,
  type ConsumptionEntry,
  type ConsumptionSegment,
  type FuelKind,
  type PricePeriod,
} from './fuel';
import { plusMonths } from './schedule';
import type { FuelType } from './vehicle';

/* ---------- Grafico ---------- */

export type ConsumptionUnit = 'km_l' | 'l_100';

/** Un punto del grafico: il pieno che chiude un tratto. */
export interface ConsumptionPoint {
  id: string;
  date: IsoDate;
  segment: ConsumptionSegment;
}

/** Tratti di un carburante nel periodo, dal più vecchio. */
export function consumptionPoints(
  entries: readonly ConsumptionEntry[],
  fuel: FuelKind,
  period: PricePeriod,
  today: IsoDate,
): ConsumptionPoint[] {
  return consumptionSegments(entries)
    .filter((s) => s.fuel === fuel && (period === 'tutto' || inLastTwelveMonths(s.endDate, today)))
    .map((s) => ({ id: s.toId, date: s.endDate, segment: s }));
}

/** Quanti pieni di quel carburante ci sono nel periodo, anche quelli da cui non esce un consumo. */
export function fullsInPeriod(
  entries: readonly ConsumptionEntry[],
  fuel: FuelKind,
  period: PricePeriod,
  today: IsoDate,
): number {
  return entries.filter((e) => e.fuel === fuel && e.isFull && (period === 'tutto' || inLastTwelveMonths(e.date, today))).length;
}

/** "su 8 pieni", oppure perché sono meno di quelli dell'elenco. */
export function countedFulls(counted: number, total: number): string {
  if (counted >= total) return `su ${groupThousands(counted)} ${counted === 1 ? 'pieno' : 'pieni'}`;
  return `su ${groupThousands(counted)} dei ${groupThousands(total)} pieni: ${total - counted === 1 ? "dall'altro" : 'dagli altri'} il consumo non si ricava, il motivo è scritto nell'elenco dei rifornimenti.`;
}

/** Valore in decimi nella misura scelta. */
export function consumptionTenths(c: Consumption, unit: ConsumptionUnit): number {
  return unit === 'km_l' ? kmPerLiterTenths(c) : litersPer100Tenths(c);
}

/** "17,1 km/l" oppure "5,8 l/100 km". */
export function formatConsumptionIn(c: Consumption, unit: ConsumptionUnit): string {
  return `${oneDecimal(consumptionTenths(c, unit))} ${unit === 'km_l' ? 'km/l' : 'l/100 km'}`;
}

/** La scala più stretta del grafico: 1 km/l o 1 l/100 km, per non ingrandire differenze minime. */
export function consumptionRange(tenths: readonly number[]): { lo: number; hi: number } {
  return valueRange(tenths, 10);
}

/* ---------- «Consumi più del solito» ---------- */

/** Quanti pieni recenti si guardano, e quanti ne servono almeno per il confronto. */
export const TREND_FULLS = 3;
/** Da quanto in più compare l'avviso. */
export const HIGH_CONSUMPTION_PERCENT = 15;

export interface ConsumptionTrend {
  recent: Consumption;
  usual: Consumption;
  /** Con che cosa si confronta. */
  basis: 'stessi_mesi' | 'dodici_mesi';
  /** Quanti litri per 100 km in più, in percentuale (negativa se consuma meno). */
  morePercent: number;
  high: boolean;
}

/** L'auto va con un carburante solo: solo così km e litri si riferiscono alla stessa cosa. */
function onlyFuel(vehicleFuel: FuelType): FuelKind | null {
  const kinds = fuelKindsFor(vehicleFuel);
  return kinds.length === 1 ? kinds[0] : null;
}

/**
 * I tratti che contano per l'avviso: senza quelli impossibili (di solito un errore nei dati, P102) e
 * senza quelli con un altro carburante in mezzo (l'auto prima era a GPL e poi è stata cambiata).
 */
function trendSegments(entries: readonly ConsumptionEntry[], vehicleFuel: FuelType): ConsumptionSegment[] {
  const fuel = onlyFuel(vehicleFuel);
  if (fuel === null) return [];
  const sorted = [...entries].sort(compareFuelEntries);
  const position = new Map(sorted.map((e, i) => [e.id, i]));
  const mixed = (s: ConsumptionSegment) =>
    sorted.slice(position.get(s.fromId), position.get(s.toId)).some((e) => e.fuel !== fuel);
  return consumptionSegments(entries).filter((s) => {
    const kmPerLiter = (s.distanceKm * 100) / s.litersCl;
    return s.fuel === fuel && kmPerLiter >= KM_PER_LITER_MIN && kmPerLiter <= KM_PER_LITER_MAX && !mixed(s);
  });
}

/** null se i pieni non bastano o sono troppo vecchi per dire qualcosa. */
function trendOf(segments: readonly ConsumptionSegment[], today: IsoDate): ConsumptionTrend | null {
  const recent = segments.slice(-TREND_FULLS);
  const before = segments.slice(0, -TREND_FULLS);
  if (recent.length < TREND_FULLS || !inLastTwelveMonths(recent[0].endDate, today)) return null;

  const firstDate = recent[0].endDate;
  // Mesi interi: "2025-11" … "2026-01" un anno prima.
  const fromMonth = plusMonths(firstDate, -12).slice(0, 7);
  const toMonth = plusMonths(recent[recent.length - 1].endDate, -12).slice(0, 7);
  const sameMonths = before.filter((s) => s.endDate.slice(0, 7) >= fromMonth && s.endDate.slice(0, 7) <= toMonth);
  const enough = sameMonths.length >= TREND_FULLS;
  const compared = enough ? sameMonths : before.filter((s) => s.endDate >= plusMonths(firstDate, -12));
  if (compared.length < TREND_FULLS) return null;

  const now = totalConsumption(recent) as Consumption;
  const usual = totalConsumption(compared) as Consumption;
  // l/100 km di adesso ÷ quelli di solito: frazione di numeri interi, così il 15% esatto è esatto.
  const nowPart = now.litersCl * usual.distanceKm;
  const usualPart = usual.litersCl * now.distanceKm;
  return {
    recent: now,
    usual,
    basis: enough ? 'stessi_mesi' : 'dodici_mesi',
    morePercent: Math.round((nowPart / usualPart - 1) * 100),
    high: nowPart * 100 >= usualPart * (100 + HIGH_CONSUMPTION_PERCENT),
  };
}

/** Il confronto di oggi, o null (auto a GPL o «altro», pochi pieni, pieni vecchi). */
export function consumptionTrend(
  entries: readonly ConsumptionEntry[],
  vehicleFuel: FuelType,
  today: IsoDate,
): ConsumptionTrend | null {
  return trendOf(trendSegments(entries, vehicleFuel), today);
}

/** Il giorno da ricordare con «Ho capito»: quello dell'ultimo pieno contato. */
export function dismissalDate(entries: readonly ConsumptionEntry[], vehicleFuel: FuelType): IsoDate | null {
  return trendSegments(entries, vehicleFuel).at(-1)?.endDate ?? null;
}

/**
 * true se l'avviso va mostrato in Home: il consumo è alto e, dopo «Ho capito», è tornato normale
 * almeno una volta. Si rifà il confronto pieno per pieno da allora: un periodo con dati insufficienti
 * non conta come «tornato normale».
 */
export function showTrendAtHome(
  entries: readonly ConsumptionEntry[],
  vehicleFuel: FuelType,
  dismissedOn: IsoDate | null,
  today: IsoDate,
): boolean {
  const segments = trendSegments(entries, vehicleFuel);
  if (!trendOf(segments, today)?.high) return false;
  if (dismissedOn === null) return true;
  const seen = segments.filter((s) => s.endDate <= dismissedOn).length;
  for (let count = Math.max(seen, 1); count < segments.length; count += 1) {
    const then = trendOf(segments.slice(0, count), segments[count - 1].endDate);
    if (then && !then.high) return true;
  }
  return false;
}

/** I due numeri dell'avviso: "Negli ultimi 3 pieni: 14,5 km/l." e "Negli stessi mesi di un anno fa: 17,0 km/l." */
export function trendTexts(trend: ConsumptionTrend): { recent: string; usual: string } {
  const usualLabel = trend.basis === 'stessi_mesi' ? 'Negli stessi mesi di un anno fa' : 'Nei 12 mesi prima';
  return {
    recent: `Negli ultimi ${TREND_FULLS} pieni: ${formatConsumptionIn(trend.recent, 'km_l')}`,
    usual: `${usualLabel}: ${formatConsumptionIn(trend.usual, 'km_l')}`,
  };
}
