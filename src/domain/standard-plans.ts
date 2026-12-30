/**
 * Piani proposti in base all'alimentazione (v1.1, SPEC.md §5.5) e "Al tagliando" di ogni piano.
 *
 * Dalla v1.1 i modelli Fiat e Kia non ci sono più: a un'auto nuova l'app propone i piani adatti
 * alla sua alimentazione e alle sue parti (distribuzione a cinghia o a catena, AdBlue). L'utente
 * toglie la spunta a quelli che non vuole. I valori sono INDICATIVI, per uso normale: vanno
 * confrontati con il libretto o con l'officina e restano modificabili.
 *
 * "Al tagliando" (service_slot) dice come il piano sta nel tagliando:
 * - 'tagliando': è il tagliando stesso (controlli generali), con il suo avviso;
 * - 'ogni': si fa a ogni tagliando. Basta l'avviso del tagliando, se l'auto ne ha uno attivo;
 * - 'alterno': "Quando tocca" (fino al 09/12/2026 "Un tagliando sì e uno no"): sta nel tagliando, ma
 *   è già spuntato solo quando la sua scadenza è vicina (alternateDueNow). Vale per qualsiasi
 *   intervallo, per esempio le pastiglie dei freni ogni 30.000 km;
 * - 'parte': lavoro a parte, con il suo avviso.
 */
import type { IsoDate } from './clock';
import { categoryFitsFuel, type BuiltInCategory } from './service';
import type { FuelType } from './vehicle';

export type ServiceSlot = 'tagliando' | 'ogni' | 'alterno' | 'parte';

export const SERVICE_SLOTS: readonly ServiceSlot[] = ['tagliando', 'ogni', 'alterno', 'parte'];

export const SERVICE_SLOT_LABELS: Record<ServiceSlot, string> = {
  tagliando: 'È il tagliando',
  ogni: 'A ogni tagliando',
  alterno: 'Al tagliando, se serve',
  parte: 'A parte',
};

/**
 * Le scelte di "Al tagliando" nel modulo della manutenzione (v1.1): «È il tagliando» non si propone più,
 * perché ogni auto ha già il suo tagliando e sceglierlo su un'altra manutenzione ne farebbe un secondo.
 * Resta solo per la manutenzione che è già il tagliando, così la scelta attuale si vede.
 */
export function serviceSlotChoices(current: ServiceSlot): ServiceSlot[] {
  return SERVICE_SLOTS.filter((slot) => slot !== 'tagliando' || current === 'tagliando');
}

/** Un valore sconosciuto (o NULL, non ancora dedotto) vale "a parte". */
export function toServiceSlot(value: unknown): ServiceSlot {
  return SERVICE_SLOTS.includes(value as ServiceSlot) ? (value as ServiceSlot) : 'parte';
}

/** Distribuzione: null = "non lo so" (la cinghia resta proposta). */
export type TimingDrive = 'cinghia' | 'catena';

export interface VehicleParts {
  timingDrive: TimingDrive | null;
  hasAdblue: boolean;
}

export interface StandardPlan {
  /** Stessa chiave di template_item_key: dà al piano la sua icona (theme/accents.ts). */
  key: string;
  name: string;
  category: BuiltInCategory;
  intervalKm: number | null;
  intervalMonths: number | null;
  slot: ServiceSlot;
  note: string | null;
  /** Alimentazioni per cui si propone; null = tutte. */
  fuels: readonly FuelType[] | null;
  /** Si propone solo se l'auto ha questa parte. */
  needs?: 'cinghia' | 'adblue';
}

const WITH_SPARK_PLUGS: readonly FuelType[] = ['benzina', 'benzina_gpl'];

const GPL_PLUGS_NOTE = 'Con il GPL le candele si consumano prima.';
const HYDRAULIC_TAPPETS_NOTE = "Se il motore ha le punterie idrauliche non serve: chiedi all'officina.";
const GPL_VALVES_NOTE = `Con il GPL le valvole lavorano di più. ${HYDRAULIC_TAPPETS_NOTE}`;

/**
 * La nota di una scadenza, senza le frasi sul GPL se l'auto non ce l'ha (29/12/2026). La nota salvata
 * non si tocca (torna se si mette il GPL). Cambia solo il testo proposto dall'app, parola per parola:
 * una nota scritta a mano resta com'è.
 */
export function noteForFuel(note: string | null, fuel: string | null): string | null {
  if (fuel === 'benzina_gpl') return note;
  if (note === GPL_PLUGS_NOTE) return null;
  return note === GPL_VALVES_NOTE ? HYDRAULIC_TAPPETS_NOTE : note;
}

export const STANDARD_PLANS: readonly StandardPlan[] = [
  {
    key: 'tagliando',
    name: 'Tagliando: controlli generali',
    category: 'tagliando',
    intervalKm: 15_000,
    intervalMonths: 12,
    slot: 'tagliando',
    note: 'Livelli, freni, gomme, luci, batteria, cinghia servizi e diagnosi al computer.',
    fuels: null,
  },
  {
    key: 'olio',
    name: 'Olio motore e filtro olio',
    category: 'olio_filtri',
    intervalKm: 15_000,
    intervalMonths: 12,
    slot: 'ogni',
    note: 'Uso gravoso (tragitti brevi, traffico, strade polverose): più spesso.',
    fuels: null,
  },
  {
    key: 'filtro-abitacolo',
    name: 'Filtro abitacolo',
    category: 'clima_abitacolo',
    intervalKm: 15_000,
    intervalMonths: 12,
    slot: 'ogni',
    note: null,
    fuels: null,
  },
  {
    key: 'filtro-aria',
    name: 'Filtro aria',
    category: 'olio_filtri',
    intervalKm: 15_000,
    intervalMonths: 12,
    slot: 'ogni',
    note: 'Zone polverose: più spesso.',
    fuels: null,
  },
  {
    key: 'controllo-freni',
    name: 'Controllo freni',
    category: 'freni',
    intervalKm: 15_000,
    intervalMonths: 12,
    slot: 'ogni',
    note: 'Spessore di pastiglie e dischi, livello del liquido, freno a mano.',
    fuels: null,
  },
  {
    key: 'pastiglie',
    name: 'Pastiglie freni',
    category: 'freni',
    intervalKm: 30_000,
    intervalMonths: null,
    slot: 'alterno',
    note: 'Valore indicativo: dipende molto da come e dove guidi. Al controllo freni il meccanico ti dice se vanno cambiate prima.',
    fuels: null,
  },
  {
    key: 'dischi',
    name: 'Dischi freni',
    category: 'freni',
    intervalKm: 60_000,
    intervalMonths: null,
    slot: 'alterno',
    note: 'Valore indicativo: di solito si cambiano ogni due cambi di pastiglie.',
    fuels: null,
  },
  {
    key: 'liquido-freni',
    name: 'Liquido freni',
    category: 'freni',
    intervalKm: null,
    intervalMonths: 24,
    slot: 'alterno',
    note: null,
    fuels: null,
  },
  {
    key: 'candele',
    name: 'Candele di accensione',
    category: 'olio_filtri',
    intervalKm: 30_000,
    intervalMonths: 24,
    slot: 'alterno',
    note: GPL_PLUGS_NOTE,
    fuels: WITH_SPARK_PLUGS,
  },
  {
    key: 'filtro-gpl',
    name: 'Filtro GPL (fase gassosa)',
    category: 'impianto_gpl',
    intervalKm: 15_000,
    intervalMonths: 12,
    slot: 'ogni',
    note: "Controlla anche tubazioni, raccordi e fissaggio del serbatoio.",
    fuels: ['benzina_gpl'],
  },
  {
    key: 'gpl-fase-liquida',
    name: 'Filtro GPL (fase liquida) e controllo del riduttore',
    category: 'impianto_gpl',
    intervalKm: 30_000,
    intervalMonths: 24,
    slot: 'alterno',
    note: null,
    fuels: ['benzina_gpl'],
  },
  {
    key: 'valvole',
    name: 'Controllo gioco valvole',
    category: 'olio_filtri',
    intervalKm: 30_000,
    intervalMonths: 24,
    slot: 'alterno',
    note: GPL_VALVES_NOTE,
    fuels: ['benzina_gpl'],
  },
  {
    key: 'filtro-gasolio',
    name: 'Filtro gasolio',
    category: 'impianto_diesel',
    intervalKm: 30_000,
    intervalMonths: 24,
    slot: 'alterno',
    note: null,
    fuels: ['diesel'],
  },
  {
    key: 'fap',
    name: 'Controllo filtro antiparticolato (FAP)',
    category: 'impianto_diesel',
    intervalKm: 15_000,
    intervalMonths: 12,
    slot: 'ogni',
    note: "Solo se la tua auto ce l'ha. Con tanti tragitti brevi il FAP si intasa prima.",
    fuels: ['diesel'],
  },
  {
    key: 'candelette',
    name: 'Candelette',
    category: 'olio_filtri',
    intervalKm: 100_000,
    intervalMonths: null,
    slot: 'parte',
    note: 'Se l\'auto fatica ad avviarsi a freddo, falle controllare prima.',
    fuels: ['diesel'],
  },
  {
    key: 'adblue',
    name: 'Controllo AdBlue',
    category: 'impianto_diesel',
    intervalKm: 15_000,
    intervalMonths: 12,
    slot: 'ogni',
    note: 'Il rabbocco si fa quando lo chiede la spia.',
    fuels: ['diesel'],
    needs: 'adblue',
  },
  {
    key: 'distribuzione',
    name: 'Cinghia di distribuzione',
    category: 'olio_filtri',
    intervalKm: 120_000,
    intervalMonths: 72,
    slot: 'parte',
    note: 'Il valore cambia molto da motore a motore: controlla il libretto.',
    fuels: null,
    needs: 'cinghia',
  },
  {
    key: 'liquido-refrigerante',
    name: 'Liquido refrigerante',
    category: 'olio_filtri',
    intervalKm: 120_000,
    intervalMonths: 60,
    slot: 'parte',
    note: null,
    fuels: null,
  },
];

/**
 * Piani da proporre a un'auto. Senza alimentazione nessuno. La cinghia si propone anche con
 * "non lo so"; il controllo AdBlue solo per il diesel con l'AdBlue.
 */
export function proposePlans(fuel: FuelType | null, parts: VehicleParts): StandardPlan[] {
  if (!fuel) return [];
  return STANDARD_PLANS.filter((p) => {
    if (p.fuels !== null && !p.fuels.includes(fuel)) return false;
    if (p.needs === 'cinghia') return parts.timingDrive !== 'catena';
    if (p.needs === 'adblue') return fuel === 'diesel' && parts.hasAdblue;
    return true;
  });
}

/**
 * Manutenzioni di base (v1.1, PROGETTO-SCADENZE-09-12-2026, SPEC P48): si creano da sole con l'auto.
 * Il tagliando, i lavori che si fanno a ogni tagliando e la cinghia. Le altre sono facoltative:
 * si aggiungono da «+ Manutenzione» (consigliate).
 */
export function isBasePlan(plan: Pick<StandardPlan, 'key' | 'slot'>): boolean {
  return plan.slot === 'tagliando' || plan.slot === 'ogni' || plan.key === 'distribuzione';
}

/** Le manutenzioni di base adatte a un'auto. */
export function basePlans(fuel: FuelType | null, parts: VehicleParts): StandardPlan[] {
  return proposePlans(fuel, parts).filter(isBasePlan);
}

/**
 * Voci delle manutenzioni facoltative, anche dei vecchi modelli Fiat e Kia ("punterie"). La
 * migrazione 9 toglie quelle mai compilate: la lista lì è scritta a mano e un test la confronta con questa.
 */
export const OPTIONAL_PLAN_KEYS: readonly string[] = [
  ...STANDARD_PLANS.filter((p) => !isBasePlan(p)).map((p) => p.key),
  'punterie',
];

/**
 * I lavori proposti che con la modifica dell'auto (alimentazione, distribuzione, AdBlue) non servono
 * più: andavano bene prima e ora no. Quelli creati a mano non si toccano. Il controllo valvole non si
 * propone mai da eliminare (serve anche a benzina con le punterie meccaniche); con «altro», che può
 * essere metano, restano le candele.
 */
export function obsoletePlans<T extends { templateItemKey: string | null }>(
  before: { fuel: FuelType; parts: VehicleParts },
  after: { fuel: FuelType; parts: VehicleParts },
  plans: readonly T[],
): T[] {
  const fitting = ({ fuel, parts }: { fuel: FuelType; parts: VehicleParts }) =>
    new Set([...proposePlans(fuel, parts).map((p) => p.key), ...(fuel === 'altro' ? ['candele'] : [])]);
  const had = fitting(before);
  const has = fitting(after);
  return plans.filter((p) => {
    if (p.templateItemKey === null) return false;
    const key = SAME_AS[p.templateItemKey] ?? p.templateItemKey;
    return key !== 'valvole' && had.has(key) && !has.has(key);
  });
}

export type StandardDeadlineType = 'assicurazione' | 'bollo' | 'revisione' | 'serbatoio_gpl';

/** Scadenze amministrative da creare con un'auto nuova: il serbatoio GPL solo con il GPL. */
export function proposeDeadlines(fuel: FuelType): { type: StandardDeadlineType; recurrenceMonths: number }[] {
  const list: { type: StandardDeadlineType; recurrenceMonths: number }[] = [
    { type: 'assicurazione', recurrenceMonths: 12 },
    { type: 'bollo', recurrenceMonths: 12 },
    { type: 'revisione', recurrenceMonths: 24 },
  ];
  if (fuel === 'benzina_gpl') list.push({ type: 'serbatoio_gpl', recurrenceMonths: 120 });
  return list;
}

/**
 * Chiavi già coperte da un piano esistente: i piani dei vecchi modelli usano a volte chiavi
 * diverse per la stessa cosa (il controllo delle punterie della Fiat è il controllo valvole).
 */
const SAME_AS: Record<string, string> = { punterie: 'valvole' };

/**
 * Dopo un cambio di alimentazione o delle parti: i piani proposti che l'auto non ha ancora,
 * guardando la voce da cui viene ogni piano (template_item_key). I piani creati a mano non
 * hanno voce: non coprono nulla.
 */
export function missingStandardPlans(
  fuel: FuelType,
  parts: VehicleParts,
  existingKeys: readonly (string | null)[],
): StandardPlan[] {
  const have = new Set(existingKeys.filter((k): k is string => k !== null).map((k) => SAME_AS[k] ?? k));
  return proposePlans(fuel, parts).filter((p) => !have.has(p.key));
}

/**
 * «+ Manutenzione» (v1.1, P48): le consigliate per l'auto che non ha ancora. Se l'auto ha già un
 * tagliando (anche creato a mano, senza voce) non se ne propone un altro.
 */
export function suggestedPlans(
  fuel: FuelType,
  parts: VehicleParts,
  plans: readonly { templateItemKey: string | null; serviceSlot: ServiceSlot | null }[],
): StandardPlan[] {
  const hasTagliando = plans.some((p) => p.serviceSlot === 'tagliando');
  return missingStandardPlans(
    fuel,
    parts,
    plans.map((p) => p.templateItemKey),
  ).filter((p) => !(hasTagliando && p.slot === 'tagliando'));
}

/* ---------- «Copia da un'altra auto» (21/12/2026) ---------- */

/**
 * Voci che stanno in «Motore», un gruppo per tutte le auto, ma servono solo ad alcune alimentazioni:
 * per queste non basta guardare il gruppo. Le candele restano anche ad «altro», che può essere metano.
 */
const KEY_FUEL_ONLY: Record<string, readonly string[]> = {
  candele: ['benzina', 'benzina_gpl', 'altro'],
  candelette: ['diesel'],
};

function planFitsFuel(plan: { category: string; templateItemKey: string | null }, fuel: string | null): boolean {
  const only = plan.templateItemKey ? KEY_FUEL_ONLY[plan.templateItemKey] : undefined;
  // Copiando, ad «altro» non si propongono i lavori di GPL e diesel (negli interventi invece li vede).
  if (fuel === 'altro' && (plan.category === 'impianto_gpl' || plan.category === 'impianto_diesel')) return false;
  return categoryFitsFuel(plan.category, fuel) && (!only || fuel === null || only.includes(fuel));
}

/** Cinghia e AdBlue, con le stesse regole delle scadenze proposte (proposePlans). */
function planFitsParts(key: string | null, fuel: string | null, parts: VehicleParts | null): boolean {
  const needs = STANDARD_PLANS.find((p) => p.key === key)?.needs;
  if (!needs || !parts) return true;
  return needs === 'cinghia' ? parts.timingDrive !== 'catena' : fuel === 'diesel' && parts.hasAdblue;
}

/** Una cinghia di distribuzione scritta a mano (o nata da «Ricordamelo di nuovo»): non ha la voce consigliata. */
function isTimingBeltName(name: string): boolean {
  return /cinghi[ae]/i.test(name) && /distribuzione/i.test(name) && !/catena/i.test(name);
}

interface CopyCandidate {
  id: string;
  name: string;
  category: string;
  templateItemKey: string | null;
  serviceSlot: ServiceSlot | null;
}

export interface CopySplit<T> {
  /** Da proporre: l'auto non le ha e le servono. */
  copyable: T[];
  /** Quante non si propongono perché l'auto le ha già. */
  alreadyThere: number;
  /** Quante non si propongono perché non le servono (il filtro GPL a un'auto a benzina, la cinghia a una a catena). */
  notForCar: number;
}

/**
 * Le scadenze di un'altra auto che si possono copiare: non quelle che l'auto ha già (stessa voce
 * consigliata, stesso nome, o un secondo tagliando) e non quelle che non servono alla sua alimentazione
 * o alle sue parti (cinghia, AdBlue).
 */
export function splitCopyablePlans<T extends CopyCandidate>(
  source: readonly T[],
  target: readonly Omit<CopyCandidate, 'id'>[],
  fuel: string | null,
  parts: VehicleParts | null = null,
): CopySplit<T> {
  const norm = (name: string) => name.trim().toLocaleLowerCase('it');
  const keys = new Set(target.flatMap((p) => (p.templateItemKey ? [SAME_AS[p.templateItemKey] ?? p.templateItemKey] : [])));
  const names = new Set(target.map((p) => norm(p.name)));
  const hasTagliando = target.some((p) => p.serviceSlot === 'tagliando');
  const split: CopySplit<T> = { copyable: [], alreadyThere: 0, notForCar: 0 };
  for (const plan of source) {
    const key = plan.templateItemKey ? (SAME_AS[plan.templateItemKey] ?? plan.templateItemKey) : null;
    if ((key !== null && keys.has(key)) || names.has(norm(plan.name)) || (hasTagliando && plan.serviceSlot === 'tagliando')) {
      split.alreadyThere += 1;
    } else if (!planFitsFuel(plan, fuel) || !planFitsParts(key ?? (isTimingBeltName(plan.name) ? 'distribuzione' : null), fuel, parts)) {
      split.notForCar += 1;
    } else {
      split.copyable.push(plan);
    }
  }
  return split;
}

/* ---------- "Al tagliando" dei piani che non l'hanno ancora ---------- */

interface Interval {
  intervalKm: number | null;
  intervalMonths: number | null;
}

/**
 * Deduce "Al tagliando" di un piano confrontando il suo intervallo con quello del tagliando:
 * stesso intervallo → a ogni tagliando; il doppio → un tagliando sì e uno no; altrimenti a
 * parte. Si guardano solo le misure che hanno tutti e due (km e/o mesi), e devono dare lo stesso
 * risultato. Senza tagliando, o senza misure in comune: a parte.
 */
export function inferServiceSlot(plan: Interval, tagliando: Interval | null): Exclude<ServiceSlot, 'tagliando'> {
  if (!tagliando) return 'parte';
  const ratios: number[] = [];
  if (plan.intervalKm !== null && tagliando.intervalKm !== null && tagliando.intervalKm > 0) {
    ratios.push(plan.intervalKm / tagliando.intervalKm);
  }
  if (plan.intervalMonths !== null && tagliando.intervalMonths !== null && tagliando.intervalMonths > 0) {
    ratios.push(plan.intervalMonths / tagliando.intervalMonths);
  }
  if (ratios.length === 0) return 'parte';
  if (ratios.every((r) => r === 1)) return 'ogni';
  if (ratios.every((r) => r === 2)) return 'alterno';
  return 'parte';
}

/**
 * Quale piano è il tagliando di un'auto: quello segnato così; se nessuno, quello che viene
 * dalla voce "tagliando" di un modello; se nessuno, il primo della categoria Tagliando.
 */
export function findTagliandoPlan<
  T extends { id: string; serviceSlot: ServiceSlot | null; templateItemKey: string | null; category: string; position: number },
>(plans: readonly T[]): T | null {
  const byPosition = [...plans].sort((a, b) => a.position - b.position);
  return (
    byPosition.find((p) => p.serviceSlot === 'tagliando') ??
    byPosition.find((p) => p.templateItemKey === 'tagliando') ??
    byPosition.find((p) => p.category === 'tagliando') ??
    null
  );
}

/* ---------- Tagliando: i piani "quando tocca" che toccano questa volta ---------- */

function addMonthsIso(date: IsoDate, months: number): IsoDate {
  const [y, m, d] = date.split('-').map(Number);
  const total = y * 12 + (m - 1) + months;
  const year = Math.floor(total / 12);
  const month = (total % 12) + 1;
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${year}-${String(month).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}` as IsoDate;
}

/**
 * Un piano "quando tocca" tocca a questo tagliando se, senza farlo ora, scadrebbe
 * prima di metà strada verso il prossimo tagliando: le sue scadenze (km o data) cadono entro
 * metà intervallo del tagliando da oggi. Senza "ultima volta" non si sa: non tocca.
 */
export function alternateDueNow(
  plan: Interval & { base: { date: IsoDate; km: number | null } | null },
  tagliando: Interval,
  service: { date: IsoDate; km: number },
): boolean {
  if (!plan.base) return false;
  if (plan.intervalKm !== null && plan.base.km !== null) {
    const dueKm = plan.base.km + plan.intervalKm;
    const margin = tagliando.intervalKm !== null ? tagliando.intervalKm / 2 : 0;
    if (dueKm <= service.km + margin) return true;
  }
  if (plan.intervalMonths !== null) {
    const dueDate = addMonthsIso(plan.base.date, plan.intervalMonths);
    const marginMonths = tagliando.intervalMonths !== null ? Math.floor(tagliando.intervalMonths / 2) : 0;
    if (dueDate <= addMonthsIso(service.date, marginMonths)) return true;
  }
  return false;
}
