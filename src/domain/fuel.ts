/**
 * Rifornimenti e consumi (SPEC.md §5.3 tabella fuel_entries, §6.2 S9-S10, §7.6).
 *
 * - Litri in centilitri e importi in centesimi: le somme sono tra interi, senza arrotondamenti.
 * - Consumi con il metodo pieno-a-pieno, per veicolo e per carburante: nelle auto bifuel benzina e
 *   GPL sono due serie separate.
 * - km/l e l/100 km si mostrano affiancati, con un decimale: "17,1 km/l · 5,8 l/100 km".
 */
import { isValidIsoDate, type IsoDate } from './clock';
import { formatEuro, groupThousands, parseEuroInput, parseIntegerInput } from './format';
import { plusMonths } from './schedule';
import { MAX_KM, type FuelType } from './vehicle';

export type FuelKind = 'benzina' | 'diesel' | 'gpl';

export const FUEL_KINDS: readonly FuelKind[] = ['benzina', 'diesel', 'gpl'];

export const FUEL_KIND_LABELS: Record<FuelKind, string> = {
  benzina: 'Benzina',
  diesel: 'Diesel',
  gpl: 'GPL',
};

/** Litri massimi di un rifornimento (150 l): intercetta gli errori di battitura. */
export const MAX_LITERS_CL = 15_000;
/** Importo massimo di un rifornimento: 1.000 €. */
export const MAX_FUEL_COST_CENTS = 100_000;
/** Prezzo al litro fuori da questo intervallo: si chiede "Sei sicuro?" (0,30–4,00 €/l). */
export const PRICE_MIN_MILLI = 300;
export const PRICE_MAX_MILLI = 4_000;

/**
 * Carburanti che si possono scegliere per un veicolo.
 * Auto bifuel: prima il GPL (il più usato), poi la benzina. Veicoli "altro" (metano, elettrico): nessuno,
 * il registro dei rifornimenti è disattivato.
 */
export function fuelKindsFor(type: FuelType): FuelKind[] {
  switch (type) {
    case 'benzina':
      return ['benzina'];
    case 'diesel':
      return ['diesel'];
    case 'benzina_gpl':
      return ['gpl', 'benzina'];
    case 'altro':
      return [];
  }
}

export function fuelLogEnabled(type: FuelType): boolean {
  return fuelKindsFor(type).length > 0;
}

/**
 * Carburante proposto per un nuovo rifornimento: quello del veicolo; per le bifuel sempre il GPL,
 * il pieno più frequente (v1.6, scelta dell'utente: prima si proponeva l'ultimo usato e dopo un
 * pieno di benzina il successivo partiva da «Benzina» senza accorgersene).
 */
export function defaultFuel(type: FuelType): FuelKind | null {
  return fuelKindsFor(type)[0] ?? null;
}

export interface FuelEntry {
  id: string;
  vehicleId: string;
  date: IsoDate;
  km: number;
  fuel: FuelKind;
  litersCl: number;
  totalCents: number;
  isFull: boolean;
  /** "Prima di questo c'è un rifornimento che non ho registrato". */
  missedPrevious: boolean;
  station: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Valori del modulo così come li scrive l'utente. */
export interface FuelDraft {
  date: IsoDate | null;
  kmText: string;
  fuel: FuelKind | null;
  litersText: string;
  totalText: string;
  isFull: boolean;
  missedPrevious: boolean;
  station: string;
  notes: string;
}

/** Dati del rifornimento pronti per il database. */
export interface FuelInput {
  date: IsoDate;
  km: number;
  fuel: FuelKind;
  litersCl: number;
  totalCents: number;
  isFull: boolean;
  missedPrevious: boolean;
  station: string | null;
  notes: string | null;
}

export type FuelField = keyof FuelDraft;

export type FuelValidation =
  | { ok: true; value: FuelInput }
  | { ok: false; errors: Partial<Record<FuelField, string>> };

/**
 * Legge i litri scritti dall'utente e li restituisce in centilitri.
 * Accetta "35", "35,5", "35.50", "35,123 l": la virgola o il punto separano i decimali (un rifornimento
 * non arriva mai a 1.000 litri, quindi il punto non separa le migliaia).
 * Con 3 decimali (come sullo scontrino) si arrotonda al centilitro: 35,125 → 35,13 l.
 * Restituisce null se il testo non è valido.
 */
export function parseLitersInput(text: string): number | null {
  const cleaned = text.replace(/\s/g, '').replace(/l$/i, '').replace(',', '.');
  const match = /^(\d{1,4})(?:\.(\d{1,3}))?$/.exec(cleaned);
  if (!match) return null;
  const thousandths = Number(match[1]) * 1000 + Number((match[2] ?? '').padEnd(3, '0'));
  return Math.round(thousandths / 10);
}

/** 3512 cl → "35,12 l". */
export function formatLiters(litersCl: number): string {
  return `${groupThousands(Math.trunc(litersCl / 100))},${String(litersCl % 100).padStart(2, '0')} l`;
}

/** Prezzo al litro in millesimi di euro (1,789 €/l → 1789), arrotondato. */
export function pricePerLiterMilli(totalCents: number, litersCl: number): number {
  return Math.round((totalCents * 1000) / litersCl);
}

/** "1,789 €/l": tre decimali, come sui cartelli dei distributori. */
export function formatPricePerLiter(totalCents: number, litersCl: number): string {
  return formatMilliPerLiter(pricePerLiterMilli(totalCents, litersCl));
}

/** true se il prezzo al litro è insolito (probabile errore nei litri o nell'importo). */
export function isSuspiciousPrice(totalCents: number, litersCl: number): boolean {
  const milli = pricePerLiterMilli(totalCents, litersCl);
  return milli < PRICE_MIN_MILLI || milli > PRICE_MAX_MILLI;
}

function emptyToNull(text: string): string | null {
  const trimmed = text.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Controlla il modulo del rifornimento.
 * - Data, km, carburante, litri e importo obbligatori; data non nel futuro.
 * - Il carburante deve essere tra quelli ammessi (per le bifuel: benzina o GPL). In modifica la
 *   schermata aggiunge il carburante già salvato, anche se il veicolo nel frattempo è cambiato.
 * La coerenza dei km con le altre letture si controlla a parte (odometer.ts, checkReading).
 */
export function validateFuelDraft(
  draft: FuelDraft,
  options: { today: IsoDate; allowedFuels: readonly FuelKind[] },
): FuelValidation {
  const errors: Partial<Record<FuelField, string>> = {};

  if (!draft.date) errors.date = 'Scegli la data.';
  else if (!isValidIsoDate(draft.date)) errors.date = 'Data non valida.';
  else if (draft.date > options.today) errors.date = 'La data non può essere nel futuro.';

  const km = parseIntegerInput(draft.kmText);
  if (!draft.kmText.trim()) errors.kmText = 'Inserisci i km del contachilometri.';
  else if (km === null || km > MAX_KM) errors.kmText = 'Km non validi: scrivi solo numeri, es. 193000.';

  if (!draft.fuel) errors.fuel = 'Scegli il carburante.';
  else if (!options.allowedFuels.includes(draft.fuel)) errors.fuel = "Carburante non previsto per quest'auto.";

  const litersCl = parseLitersInput(draft.litersText);
  if (!draft.litersText.trim()) errors.litersText = 'Inserisci i litri.';
  else if (litersCl === null) errors.litersText = 'Litri non validi: scrivi ad esempio 35,50.';
  else if (litersCl <= 0) errors.litersText = 'I litri devono essere più di zero.';
  else if (litersCl > MAX_LITERS_CL) errors.litersText = `Al massimo ${MAX_LITERS_CL / 100} litri: controlla le cifre.`;

  const totalCents = parseEuroInput(draft.totalText);
  if (!draft.totalText.trim()) errors.totalText = "Inserisci l'importo pagato.";
  else if (totalCents === null) errors.totalText = 'Importo non valido: scrivi ad esempio 45,50.';
  else if (totalCents <= 0) errors.totalText = "L'importo deve essere più di zero.";
  else if (totalCents > MAX_FUEL_COST_CENTS) errors.totalText = `Al massimo ${formatEuro(MAX_FUEL_COST_CENTS)}: controlla le cifre.`;

  const station = emptyToNull(draft.station);
  if (station !== null && station.length > 60) errors.station = 'Al massimo 60 caratteri.';

  const notes = emptyToNull(draft.notes);
  if (notes !== null && notes.length > 1000) errors.notes = 'Al massimo 1.000 caratteri.';

  if (Object.keys(errors).length > 0) return { ok: false, errors };

  return {
    ok: true,
    value: {
      date: draft.date as IsoDate,
      km: km as number,
      fuel: draft.fuel as FuelKind,
      litersCl: litersCl as number,
      totalCents: totalCents as number,
      isFull: draft.isFull,
      missedPrevious: draft.missedPrevious,
      station,
      notes,
    },
  };
}

/** Dati di un rifornimento che servono al calcolo dei consumi. */
export type ConsumptionEntry = Pick<
  FuelEntry,
  'id' | 'date' | 'km' | 'fuel' | 'litersCl' | 'isFull' | 'missedPrevious' | 'createdAt'
>;

/** Ordine dei rifornimenti: data, poi km, poi momento dell'inserimento (§7.6). */
export function compareFuelEntries(a: ConsumptionEntry, b: ConsumptionEntry): number {
  if (a.date !== b.date) return a.date < b.date ? -1 : 1;
  if (a.km !== b.km) return a.km - b.km;
  if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** Tratto valido tra due pieni dello stesso carburante. */
export interface ConsumptionSegment {
  fuel: FuelKind;
  /** Pieno di partenza. */
  fromId: string;
  /** Pieno di arrivo: il consumo si mostra su questo rifornimento. */
  toId: string;
  /** Data del pieno di arrivo: decide in quale periodo conta il tratto. */
  endDate: IsoDate;
  distanceKm: number;
  /** Litri dopo il pieno di partenza fino al pieno di arrivo compreso, parziali inclusi. */
  litersCl: number;
}

/**
 * Tratti validi (metodo pieno-a-pieno, §7.6), carburante per carburante:
 * - il primo pieno è solo il punto di partenza; i parziali prima di esso non contano;
 * - i parziali si sommano al pieno successivo;
 * - "ho saltato un rifornimento" interrompe la catena: se è un pieno, riparte da lì;
 * - un tratto con distanza ≤ 0 (km sbagliati) non si mostra, e la catena riparte dal pieno di arrivo.
 * Qui ci sono anche i tratti che non dicono niente sul consumo (P113): si tolgono in consumptionSegments.
 */
function allSegments(entries: readonly ConsumptionEntry[]): ConsumptionSegment[] {
  const segments: ConsumptionSegment[] = [];
  for (const fuel of FUEL_KINDS) {
    const series = entries.filter((e) => e.fuel === fuel).sort(compareFuelEntries);
    let anchor: ConsumptionEntry | null = null;
    let partialsCl = 0;
    for (const entry of series) {
      if (entry.missedPrevious) {
        anchor = entry.isFull ? entry : null;
        partialsCl = 0;
        continue;
      }
      if (!entry.isFull) {
        if (anchor) partialsCl += entry.litersCl;
        continue;
      }
      if (anchor) {
        const distanceKm = entry.km - anchor.km;
        if (distanceKm > 0) {
          segments.push({
            fuel,
            fromId: anchor.id,
            toId: entry.id,
            endDate: entry.date,
            distanceKm,
            litersCl: partialsCl + entry.litersCl,
          });
        }
      }
      anchor = entry;
      partialsCl = 0;
    }
  }
  return segments;
}

/**
 * Consumo massimo credibile (km/l) in un'auto a GPL (P113). Nelle prove su strada le più parsimoniose,
 * guidando molto piano, arrivano a 25 km/l a gas; le ibride fanno di solito 28 a benzina. Oltre, una
 * buona parte dei km è stata fatta con l'altro carburante. Provato con src/test-utils/gpl-cars.ts.
 */
export const GPL_CAR_KM_PER_LITER_MAX = { gpl: 30, benzina: 35 } as const;

/** Il motivo che nella pagina del rifornimento si spiega con una riga in più. */
export const TOO_MANY_KM = 'Non si calcola: troppi km per quei litri';

/** Prima, dopo o nella stessa sosta (stesso giorno e stessi km): l'ordine di inserimento non conta. */
function compareStops(a: ConsumptionEntry, b: ConsumptionEntry): number {
  return a.date !== b.date ? (a.date < b.date ? -1 : 1) : a.km - b.km;
}

/**
 * true se tra i due pieni c'è un rifornimento di `fuel`. Conta anche quello fatto nella sosta di
 * partenza (si viaggia con quello), non quello della sosta di arrivo.
 */
function hasFuelBetween(entries: readonly ConsumptionEntry[], from: ConsumptionEntry, to: ConsumptionEntry | null, fuel: FuelKind): boolean {
  return entries.some((e) => e.fuel === fuel && compareStops(e, from) >= 0 && (to === null || compareStops(e, to) < 0));
}

function hasGplBefore(entries: readonly ConsumptionEntry[], to: ConsumptionEntry): boolean {
  return entries.some((e) => e.fuel === 'gpl' && compareStops(e, to) < 0);
}

/**
 * Perché un tratto non dice niente sul consumo (P113), o null se va bene.
 * - Benzina con del GPL in mezzo: i km sono fatti quasi tutti a gas.
 * - GPL: la benzina in mezzo non conta, perché di solito si continua ad andare a gas.
 * - In un'auto a GPL, più km di quanti se ne possano fare con quei litri.
 */
function unreliableReason(entries: readonly ConsumptionEntry[], segment: ConsumptionSegment): string | null {
  if (segment.fuel === 'diesel') return null;
  const from = entries.find((e) => e.id === segment.fromId);
  const to = entries.find((e) => e.id === segment.toId);
  if (!from || !to) return null;
  if (segment.fuel === 'benzina' && hasFuelBetween(entries, from, to, 'gpl')) return "Non si calcola: in mezzo c'è del GPL";
  const tooFar = segment.distanceKm * 100 > segment.litersCl * GPL_CAR_KM_PER_LITER_MAX[segment.fuel];
  return tooFar && (segment.fuel === 'gpl' || hasGplBefore(entries, to)) ? TOO_MANY_KM : null;
}

/** I tratti che danno un consumo: quelli da mostrare e da contare nelle medie. */
export function consumptionSegments(entries: readonly ConsumptionEntry[]): ConsumptionSegment[] {
  return allSegments(entries).filter((s) => unreliableReason(entries, s) === null);
}

/**
 * Perché su un rifornimento non c'è il consumo (P104), con le stesse regole di consumptionSegments.
 * null se il consumo c'è.
 */
export function missingConsumptionReason(entries: readonly ConsumptionEntry[], id: string): string | null {
  const target = entries.find((e) => e.id === id);
  if (!target) return null;
  let anchor: ConsumptionEntry | null = null;
  let hadFull = false;
  const series = entries.filter((e) => e.fuel === target.fuel).sort(compareFuelEntries);
  for (const entry of series) {
    if (entry.id === id) break;
    if (entry.isFull) hadFull = true;
    if (entry.isFull) anchor = entry;
    else if (entry.missedPrevious) anchor = null;
  }
  if (target.missedPrevious) return 'Dopo un rifornimento saltato';
  if (!target.isFull) {
    if (!anchor) return hadFull ? 'Non entra nel consumo' : 'Prima serve un pieno';
    // Il tratto può chiudersi senza consumo: rifornimento saltato o km non validi.
    const closing = series.slice(series.findIndex((e) => e.id === id) + 1).find((e) => e.isFull || e.missedPrevious);
    // Un tratto a benzina con del GPL in mezzo non darà mai un consumo.
    const gplBetween = target.fuel === 'benzina' && hasFuelBetween(entries, anchor, closing ?? null, 'gpl');
    const lost = gplBetween || (closing !== undefined && (closing.missedPrevious || closing.km <= anchor.km));
    return lost ? 'Non entra nel consumo' : 'Si conta nel prossimo pieno';
  }
  if (!anchor) return hadFull ? 'Riparte da questo pieno' : 'Primo pieno: punto di partenza';
  if (target.km <= anchor.km) return 'Km non oltre il pieno precedente';
  const segment = allSegments(entries).find((s) => s.toId === id);
  return segment ? unreliableReason(entries, segment) : null;
}

/** Consumo fuori da questo intervallo (km/l): si chiede conferma (P102). */
export const KM_PER_LITER_MIN = 3;
export const KM_PER_LITER_MAX = 50;

/**
 * Il consumo impossibile che nascerebbe salvando `candidate`, o null. Si guardano solo i tratti nuovi
 * o cambiati: modificando le note di un rifornimento vecchio non si chiede di nuovo. La benzina di
 * un'auto a GPL non conta: tra due pieni di benzina si va quasi sempre a gas. I troppi km non contano
 * nemmeno se in mezzo c'è l'altro carburante: li spiega quello (P113; vale anche a impianto tolto).
 */
export function oddConsumption(
  existing: readonly ConsumptionEntry[],
  candidate: ConsumptionEntry,
  vehicleFuel: FuelType,
): ConsumptionSegment | null {
  const key = (s: ConsumptionSegment) => [s.fromId, s.toId, s.distanceKm, s.litersCl].join('|');
  const before = new Set(allSegments(existing).map(key));
  const entries = [...existing.filter((e) => e.id !== candidate.id), candidate];
  const byId = new Map(entries.map((e) => [e.id, e]));
  const otherFuelBetween = (s: ConsumptionSegment) =>
    s.fuel !== 'diesel' &&
    hasFuelBetween(entries, byId.get(s.fromId)!, byId.get(s.toId)!, s.fuel === 'gpl' ? 'benzina' : 'gpl');
  return (
    allSegments(entries).find((s) => {
      if (before.has(key(s)) || (vehicleFuel === 'benzina_gpl' && s.fuel === 'benzina')) return false;
      const kmPerLiter = (s.distanceKm * 100) / s.litersCl;
      return kmPerLiter < KM_PER_LITER_MIN || (kmPerLiter > KM_PER_LITER_MAX && !otherFuelBetween(s));
    }) ?? null
  );
}

/** "Tra un pieno e l'altro sarebbero 776 km con 1,00 l, cioè 776,0 km/l: …" */
export function oddConsumptionText(segment: ConsumptionSegment): string {
  const facts =
    `Tra un pieno e l'altro sarebbero ${groupThousands(segment.distanceKm)} km con ${formatLiters(segment.litersCl)}, ` +
    `cioè ${oneDecimal(kmPerLiterTenths(segment))} km/l: un consumo insolito. Controlla km e litri.`;
  if ((segment.distanceKm * 100) / segment.litersCl <= KM_PER_LITER_MAX) return facts;
  // Troppi km per quei litri: di solito manca un rifornimento, o si è andati con la benzina già nel serbatoio.
  const petrol = segment.fuel === 'gpl' ? ' Se hai viaggiato molto a benzina, sono giusti.' : '';
  return `${facts}${petrol} Se ti sei dimenticato di registrare un rifornimento, spunta «Ho saltato un rifornimento prima di questo».`;
}

/** Somma di distanze e litri: base delle medie di un periodo. */
export interface Consumption {
  distanceKm: number;
  litersCl: number;
}

/**
 * Media di un periodo: somma delle distanze ÷ somma dei litri dei tratti (non la media delle medie).
 * null se non ci sono tratti.
 */
export function totalConsumption(segments: readonly ConsumptionSegment[]): Consumption | null {
  if (segments.length === 0) return null;
  return segments.reduce<Consumption>(
    (sum, s) => ({ distanceKm: sum.distanceKm + s.distanceKm, litersCl: sum.litersCl + s.litersCl }),
    { distanceKm: 0, litersCl: 0 },
  );
}

/**
 * Medie di un anno di calendario per carburante: tratti che finiscono in quell'anno.
 * Solo i carburanti con almeno un tratto, nell'ordine di FUEL_KINDS.
 */
export function yearConsumption(
  segments: readonly ConsumptionSegment[],
  year: string,
): { fuel: FuelKind; consumption: Consumption }[] {
  const inYear = segments.filter((s) => s.endDate.startsWith(`${year}-`));
  return FUEL_KINDS.flatMap((fuel) => {
    const consumption = totalConsumption(inYear.filter((s) => s.fuel === fuel));
    return consumption ? [{ fuel, consumption }] : [];
  });
}

/** Inizio (escluso) degli ultimi 12 mesi: dal giorno dopo di un anno fa fino a oggi compreso. */
export function twelveMonthsStart(today: IsoDate): IsoDate {
  return plusMonths(today, -12);
}

/** true se la data è negli ultimi 12 mesi: (oggi − 12 mesi, oggi]. */
export function inLastTwelveMonths(date: IsoDate, today: IsoDate): boolean {
  return date > twelveMonthsStart(today) && date <= today;
}

/** Numero con un decimale e la virgola: 17.142 → "17,1". */
export function oneDecimal(tenths: number): string {
  return `${groupThousands(Math.trunc(tenths / 10))},${tenths % 10}`;
}

/** km/l in decimi (17,1 km/l → 171). */
export function kmPerLiterTenths(c: Consumption): number {
  return Math.round((c.distanceKm * 1000) / c.litersCl);
}

/** l/100 km in decimi (5,8 l/100 km → 58). */
export function litersPer100Tenths(c: Consumption): number {
  return Math.round((c.litersCl * 10) / c.distanceKm);
}

/** "17,1 km/l · 5,8 l/100 km". */
export function formatConsumption(c: Consumption): string {
  return `${oneDecimal(kmPerLiterTenths(c))} km/l · ${oneDecimal(litersPer100Tenths(c))} l/100 km`;
}

/**
 * Nota sotto un consumo (§7.6, P113), dai tratti che lo formano. Il GPL è sempre indicativo: l'app non sa
 * quanti km si fanno a benzina. La benzina lo è solo in un'auto a GPL, da quando si è messo del GPL:
 * i consumi di prima dell'impianto, o di dopo averlo tolto, sono normali.
 */
export function consumptionNote(
  vehicleFuel: FuelType,
  entries: readonly ConsumptionEntry[],
  segments: readonly ConsumptionSegment[],
): string | null {
  if (segments.some((s) => s.fuel === 'gpl')) return "Indicativo: se hai fatto km a benzina, in realtà l'auto consuma di più.";
  if (vehicleFuel !== 'benzina_gpl') return null;
  const ends = new Set(segments.filter((s) => s.fuel === 'benzina').map((s) => s.toId));
  return entries.some((e) => ends.has(e.id) && hasGplBefore(entries, e))
    ? 'Indicativo: una parte dei km può essere stata fatta a GPL.'
    : null;
}

/** Cosa serve per avere un consumo, quando non c'è. `withGpl`: l'auto va, o andava, anche a GPL. */
export function neededForConsumption(fuel: FuelKind, withGpl: boolean): string {
  if (fuel === 'gpl') return 'servono due pieni di GPL';
  if (withGpl && fuel === 'benzina') return 'con il GPL è normale che manchi, servono due pieni di benzina di fila';
  return 'servono due pieni';
}

/** Riepilogo degli ultimi 12 mesi (in alto nella scheda Rifornimenti). */
export interface FuelSummary {
  perFuel: { fuel: FuelKind; consumption: Consumption | null; note: string | null }[];
  /** Spesa dei rifornimenti negli ultimi 12 mesi. */
  spentCents: number;
  /** Litri riforniti negli ultimi 12 mesi. */
  litersCl: number;
  count: number;
  /** Spesa divisa tra GPL e l'altro carburante, se nel periodo ci sono entrambi (P117). */
  spentSplit: string | null;
}

/**
 * «GPL 980,00 € · Benzina 260,00 €»: quanto è andato per ciascun carburante, solo se tra questi
 * rifornimenti c'è il GPL insieme a un altro. Altrimenti il totale basta e torna `null`.
 */
export function spentSplit(entries: readonly { fuel: FuelKind; totalCents: number }[]): string | null {
  const cents = new Map<FuelKind, number>();
  for (const e of entries) cents.set(e.fuel, (cents.get(e.fuel) ?? 0) + e.totalCents);
  if (cents.size < 2 || !cents.has('gpl')) return null;
  // Il GPL per primo, come nelle medie.
  return [...cents]
    .sort(([a], [b]) => Number(b === 'gpl') - Number(a === 'gpl'))
    .map(([fuel, sum]) => `${FUEL_KIND_LABELS[fuel]}\u00a0${formatEuro(sum)}`) // nome e cifra non vanno a capo separati
    .join(' · ');
}

/**
 * Medie degli ultimi 12 mesi per carburante (tratti che finiscono nel periodo) e spesa totale.
 * Si elencano i carburanti del veicolo più quelli usati in passato nel periodo.
 */
export function fuelSummary(
  entries: readonly (ConsumptionEntry & { totalCents: number })[],
  vehicleFuel: FuelType,
  today: IsoDate,
): FuelSummary {
  const segments = consumptionSegments(entries).filter((s) => inLastTwelveMonths(s.endDate, today));
  const recent = entries.filter((e) => inLastTwelveMonths(e.date, today));
  const kinds = fuelKindsFor(vehicleFuel);
  const fuels = FUEL_KINDS.filter((f) => kinds.includes(f) || recent.some((e) => e.fuel === f)).sort(
    (a, b) => order(kinds, a) - order(kinds, b),
  );
  return {
    perFuel: fuels.map((fuel) => {
      const own = segments.filter((s) => s.fuel === fuel);
      return { fuel, consumption: totalConsumption(own), note: consumptionNote(vehicleFuel, entries, own) };
    }),
    spentCents: recent.reduce((sum, e) => sum + e.totalCents, 0),
    litersCl: recent.reduce((sum, e) => sum + e.litersCl, 0),
    count: recent.length,
    spentSplit: spentSplit(recent),
  };
}

function order(kinds: readonly FuelKind[], fuel: FuelKind): number {
  const index = kinds.indexOf(fuel);
  return index === -1 ? kinds.length + FUEL_KINDS.indexOf(fuel) : index;
}

export interface FuelYearSection<T> {
  year: string;
  totalCents: number;
  data: T[];
}

/** L'anno che si trova aperto nell'elenco: il più recente che ha rifornimenti (P117). */
export function newestFuelYear(entries: readonly { date: IsoDate }[]): string | null {
  return entries.reduce<string | null>((newest, e) => {
    const year = e.date.slice(0, 4);
    return newest === null || year > newest ? year : newest;
  }, null);
}

/** Raggruppa per anno, dal più recente; dentro l'anno mantiene l'ordine ricevuto. */
export function groupFuelByYear<T extends { date: IsoDate; totalCents: number }>(
  entries: readonly T[],
): FuelYearSection<T>[] {
  const byYear = new Map<string, T[]>();
  for (const entry of entries) {
    const year = entry.date.slice(0, 4);
    const list = byYear.get(year);
    if (list) list.push(entry);
    else byYear.set(year, [entry]);
  }
  return [...byYear.entries()]
    .sort(([a], [b]) => (a < b ? 1 : -1))
    .map(([year, data]) => ({ year, data, totalCents: data.reduce((sum, e) => sum + e.totalCents, 0) }));
}

/* ---------- Prezzo al litro: andamento e distributori (v1.1, SPEC.md P57) ---------- */

/** "1,789 €/l" da millesimi di euro al litro. */
export function formatMilliPerLiter(milli: number): string {
  return `${Math.trunc(milli / 1000)},${String(milli % 1000).padStart(3, '0')} €/l`;
}

/** Periodo del grafico: ultimi 12 mesi (scelta di partenza) o tutti i rifornimenti. */
export type PricePeriod = 'anno' | 'tutto';

type PriceEntry = ConsumptionEntry & { totalCents: number; station: string | null };

/** Un punto del grafico: un rifornimento. */
export interface PricePoint {
  id: string;
  date: IsoDate;
  milli: number;
  station: string | null;
}

/** Rifornimenti di un carburante nel periodo, dal più vecchio, con il prezzo al litro. */
export function pricePoints(entries: readonly PriceEntry[], fuel: FuelKind, period: PricePeriod, today: IsoDate): PricePoint[] {
  return entries
    .filter((e) => e.fuel === fuel && (period === 'tutto' || inLastTwelveMonths(e.date, today)))
    .sort(compareFuelEntries)
    .map((e) => ({ id: e.id, date: e.date, milli: pricePerLiterMilli(e.totalCents, e.litersCl), station: e.station }));
}

/** Prezzo medio pagato (importi diviso litri, non la media dei prezzi), il più basso e il più alto. */
export interface PriceStats {
  averageMilli: number;
  lowest: PricePoint;
  highest: PricePoint;
}

export function priceStats(entries: readonly PriceEntry[], points: readonly PricePoint[]): PriceStats | null {
  if (points.length === 0) return null;
  const ids = new Set(points.map((p) => p.id));
  const used = entries.filter((e) => ids.has(e.id));
  const cents = used.reduce((sum, e) => sum + e.totalCents, 0);
  const cl = used.reduce((sum, e) => sum + e.litersCl, 0);
  // A parità di prezzo vale il primo in ordine di data.
  const lowest = points.reduce((best, p) => (p.milli < best.milli ? p : best));
  const highest = points.reduce((best, p) => (p.milli > best.milli ? p : best));
  return { averageMilli: pricePerLiterMilli(cents, cl), lowest, highest };
}

/**
 * Chiave per riconoscere lo stesso distributore scritto in modi diversi: non contano maiuscole e
 * spazi ("Eni", "ENI " ed "E ni" sono lo stesso). Stringa vuota se il nome è vuoto.
 */
export function stationKey(name: string): string {
  return name.replace(/\s+/g, '').toLocaleLowerCase('it');
}

export interface StationPrice {
  /** Il nome come l'hai scritto l'ultima volta. */
  name: string;
  averageMilli: number;
  count: number;
}

/** Quanti rifornimenti servono perché un distributore entri nell'elenco. */
export const STATION_MIN_ENTRIES = 2;

/**
 * Distributori di un carburante negli ultimi 12 mesi, con almeno STATION_MIN_ENTRIES rifornimenti:
 * prezzo medio pagato, dal più conveniente (a parità, in ordine di nome).
 */
export function stationPrices(entries: readonly PriceEntry[], fuel: FuelKind, today: IsoDate): StationPrice[] {
  const groups = new Map<string, PriceEntry[]>();
  for (const e of entries) {
    if (e.fuel !== fuel || e.station === null || !inLastTwelveMonths(e.date, today)) continue;
    const key = stationKey(e.station);
    if (key === '') continue;
    groups.set(key, [...(groups.get(key) ?? []), e]);
  }
  return [...groups.values()]
    .filter((list) => list.length >= STATION_MIN_ENTRIES)
    .map((list) => {
      const latest = [...list].sort(compareFuelEntries)[list.length - 1];
      const cents = list.reduce((sum, e) => sum + e.totalCents, 0);
      const cl = list.reduce((sum, e) => sum + e.litersCl, 0);
      return { name: (latest.station ?? '').trim(), averageMilli: pricePerLiterMilli(cents, cl), count: list.length };
    })
    .sort((a, b) => a.averageMilli - b.averageMilli || a.name.localeCompare(b.name, 'it'));
}

/** Carburanti con almeno un rifornimento, prima quelli del veicolo (nel loro ordine). */
export function priceFuels(entries: readonly { fuel: FuelKind }[], vehicleFuel: FuelType): FuelKind[] {
  const kinds = fuelKindsFor(vehicleFuel);
  return FUEL_KINDS.filter((f) => entries.some((e) => e.fuel === f)).sort((a, b) => order(kinds, a) - order(kinds, b));
}

/** La scala più stretta del grafico del prezzo (millesimi di euro). */
const PRICE_MIN_RANGE_MILLI = 20;

/**
 * Estremi di un grafico: dal più basso al più alto, con un po' d'aria sopra e sotto e una scala mai
 * più stretta di `minRange`. Sotto non si scende oltre lo zero (con un prezzo quasi nullo usciva
 * «0,-397», P103).
 */
export function valueRange(values: readonly number[], minRange: number): { lo: number; hi: number } {
  let lo = Math.min(...values);
  let hi = Math.max(...values);
  if (hi - lo < minRange) {
    const mid = (hi + lo) / 2;
    lo = mid - minRange / 2;
    hi = mid + minRange / 2;
  }
  const pad = (hi - lo) * 0.1;
  return { lo: Math.max(0, lo - pad), hi: hi + pad };
}

/** Estremi del grafico del prezzo al litro. */
export function priceRange(prices: readonly number[]): { lo: number; hi: number } {
  return valueRange(prices, PRICE_MIN_RANGE_MILLI);
}
