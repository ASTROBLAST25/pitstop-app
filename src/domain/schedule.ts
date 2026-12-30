/**
 * Motore delle scadenze (SPEC.md §7.2, §7.3, §7.4). Solo calcoli, nessun accesso ai dati:
 * "oggi" viene sempre passato da fuori, così i test e la data simulata funzionano.
 *
 * Simboli come nella specifica: T = oggi, L = ultima lettura, K_now = km attuali,
 * D_t = scadenza a tempo, K_due = scadenza a km, K_pre = soglia di preavviso,
 * D_k / D_kpre = date stimate per arrivare a K_due / K_pre, D_eff = la prima tra D_t e D_k.
 */
import { addDays, addMonths, differenceInCalendarDays, endOfMonth, subDays } from 'date-fns';

import { fromIsoDate, toIsoDate, type IsoDate } from './clock';
import { formatDate, groupThousands, withArticle } from './format';
import { sortReadings, type Reading } from './odometer';
import type { ServiceSlot } from './standard-plans';

/** Preavviso in km (SPEC.md §5.3, impostazioni). */
export const KM_WARNING = 2000;
/** Preavviso in giorni per le scadenze a data. */
export const DAYS_WARNING = 30;
/** Validità del serbatoio GPL. */
export const GPL_TANK_MONTHS = 120;
/** Km non aggiornati da più di questi giorni: avviso in Home. */
export const STALE_KM_DAYS = 30;
/** Ricorrenza massima di una scadenza amministrativa. */
export const MAX_RECURRENCE_MONTHS = 240;

export type DueStatus = 'scaduto' | 'probabile' | 'in_arrivo' | 'da_completare' | 'ok';

export const STATUS_ORDER: Record<DueStatus, number> = {
  scaduto: 0,
  probabile: 1,
  in_arrivo: 2,
  da_completare: 3,
  ok: 4,
};

/* ---------- Date ---------- */

/** Aggiunge mesi; se il giorno non esiste nel mese di arrivo, usa l'ultimo giorno (31/01 + 1 mese = 28/02). */
export function plusMonths(date: IsoDate, months: number): IsoDate {
  return toIsoDate(addMonths(fromIsoDate(date), months));
}

export function plusDays(date: IsoDate, days: number): IsoDate {
  return toIsoDate(addDays(fromIsoDate(date), days));
}

export function minusDays(date: IsoDate, days: number): IsoDate {
  return toIsoDate(subDays(fromIsoDate(date), days));
}

/** Giorni da `from` a `to` (positivo se `to` è dopo). */
export function daysBetween(from: IsoDate, to: IsoDate): number {
  return differenceInCalendarDays(fromIsoDate(to), fromIsoDate(from));
}

export function lastDayOfMonth(date: IsoDate): IsoDate {
  return toIsoDate(endOfMonth(fromIsoDate(date)));
}

/* ---------- Media km al giorno (§7.2) ---------- */

export interface KmRate {
  kmPerDay: number;
  from: Reading;
  to: Reading;
}

/**
 * Media dei km al giorno, oppure null se non disponibile.
 * 1. L = lettura più recente; 2. F = la più vecchia con data ≥ L − 365 giorni;
 * 3. se tra F e L ci sono meno di 30 giorni, F = la più recente con data ≤ L − 30 giorni (se manca: null);
 * 4. media = (L.km − F.km) ÷ giorni.
 */
export function averageKmPerDay(readings: readonly Reading[]): KmRate | null {
  if (readings.length < 2) return null;
  const sorted = sortReadings(readings);
  const last = sorted[sorted.length - 1];
  const yearAgo = minusDays(last.date, 365);
  let first = sorted.find((r) => r.date >= yearAgo) ?? last;
  if (daysBetween(first.date, last.date) < 30) {
    const limit = minusDays(last.date, 30);
    const older = sorted.filter((r) => r.date <= limit);
    if (older.length === 0) return null;
    first = older[older.length - 1];
  }
  const days = daysBetween(first.date, last.date);
  if (days <= 0) return null;
  return { kmPerDay: (last.km - first.km) / days, from: first, to: last };
}

/**
 * Data stimata in cui si arriva a `targetKm`, partendo dall'ultima lettura.
 * null se i km sono già stati raggiunti (vale il dato reale) o se la media non c'è o è 0.
 */
export function estimateDateForKm(targetKm: number, last: Reading | null, kmPerDay: number | null): IsoDate | null {
  if (!last || targetKm <= last.km) return null;
  if (kmPerDay === null || kmPerDay <= 0) return null;
  const days = Math.ceil((targetKm - last.km) / kmPerDay - 1e-9);
  return plusDays(last.date, days);
}

/* ---------- Piani di manutenzione (§7.3) ---------- */

export interface PlanBase {
  date: IsoDate;
  km: number | null;
  /** 'manuale' = ultima esecuzione inserita a mano; 'intervento' = intervento collegato. */
  source: 'manuale' | 'intervento';
}

/** La base del piano: la più recente tra l'ultima esecuzione inserita a mano e l'ultimo intervento collegato. */
export function chooseBase(manual: PlanBase | null, lastService: PlanBase | null): PlanBase | null {
  if (!manual) return lastService;
  if (!lastService) return manual;
  if (lastService.date !== manual.date) return lastService.date > manual.date ? lastService : manual;
  return (lastService.km ?? -1) >= (manual.km ?? -1) ? lastService : manual;
}

export interface PlanRule {
  intervalKm: number | null;
  intervalMonths: number | null;
}

export interface PlanSchedule {
  status: DueStatus;
  base: PlanBase | null;
  /** D_t */
  dueDate: IsoDate | null;
  /** K_due */
  dueKm: number | null;
  /** K_pre */
  warnKm: number | null;
  /** D_k */
  estDueDate: IsoDate | null;
  /** D_kpre */
  estWarnDate: IsoDate | null;
  /** D_eff */
  effectiveDate: IsoDate | null;
  /** "scade oggi": T == D_t */
  dueToday: boolean;
  /** Km che mancano a K_due rispetto ai km attuali (negativo se superati). */
  kmLeft: number | null;
  /** Avanzamento da 0 a 1 rispetto all'intervallo. */
  progress: number;
}

export interface KmContext {
  /** K_now: km attuali (null se il veicolo non ha letture). */
  kmNow: number | null;
  /** L: ultima lettura. */
  last: Reading | null;
  /** Media km/giorno (null = non disponibile). */
  kmPerDay: number | null;
}

/** Km attuali, ultima lettura e media, calcolati dalle letture del veicolo. */
export function kmContextFrom(readings: readonly Reading[]): KmContext & { rate: KmRate | null } {
  if (readings.length === 0) return { kmNow: null, last: null, kmPerDay: null, rate: null };
  const sorted = sortReadings(readings);
  const rate = averageKmPerDay(sorted);
  return {
    kmNow: Math.max(...readings.map((r) => r.km)),
    last: sorted[sorted.length - 1],
    kmPerDay: rate?.kmPerDay ?? null,
    rate,
  };
}

const EMPTY_SCHEDULE: Omit<PlanSchedule, 'status' | 'base'> = {
  dueDate: null,
  dueKm: null,
  warnKm: null,
  estDueDate: null,
  estWarnDate: null,
  effectiveDate: null,
  dueToday: false,
  kmLeft: null,
  progress: 0,
};

export function computePlanSchedule(rule: PlanRule, base: PlanBase | null, km: KmContext, today: IsoDate): PlanSchedule {
  // Senza base, o con un intervallo a km ma senza i km della base: da completare.
  if (!base || (rule.intervalKm !== null && base.km === null)) {
    return { ...EMPTY_SCHEDULE, status: 'da_completare', base };
  }

  const dueDate = rule.intervalMonths !== null ? plusMonths(base.date, rule.intervalMonths) : null;
  const dueKm = rule.intervalKm !== null && base.km !== null ? base.km + rule.intervalKm : null;
  const warnKm = dueKm !== null ? dueKm - KM_WARNING : null;
  const estDueDate = dueKm !== null ? estimateDateForKm(dueKm, km.last, km.kmPerDay) : null;
  const estWarnDate = warnKm !== null ? estimateDateForKm(warnKm, km.last, km.kmPerDay) : null;
  const candidates = [dueDate, estDueDate].filter((d): d is IsoDate => d !== null).sort();
  const effectiveDate = candidates[0] ?? null;
  const kmLeft = dueKm !== null && km.kmNow !== null ? dueKm - km.kmNow : null;

  const kmReached = dueKm !== null && km.kmNow !== null && km.kmNow >= dueKm;
  const warnReached = warnKm !== null && km.kmNow !== null && km.kmNow >= warnKm;

  let status: DueStatus;
  if ((dueDate !== null && today > dueDate) || kmReached) status = 'scaduto';
  else if (estDueDate !== null && today >= estDueDate) status = 'probabile';
  else if (
    (dueDate !== null && today >= minusDays(dueDate, DAYS_WARNING)) ||
    warnReached ||
    (estWarnDate !== null && today >= estWarnDate)
  )
    status = 'in_arrivo';
  else status = 'ok';

  // Avanzamento: la parte (tempo o km) più avanti.
  let progress = 0;
  if (dueDate !== null) {
    const total = daysBetween(base.date, dueDate);
    if (total > 0) progress = Math.max(progress, daysBetween(base.date, today) / total);
  }
  if (dueKm !== null && base.km !== null && km.kmNow !== null && rule.intervalKm) {
    progress = Math.max(progress, (km.kmNow - base.km) / rule.intervalKm);
  }
  progress = Math.min(1, Math.max(0, progress));

  return {
    status,
    base,
    dueDate,
    dueKm,
    warnKm,
    estDueDate,
    estWarnDate,
    effectiveDate,
    dueToday: dueDate !== null && today === dueDate,
    kmLeft,
    progress,
  };
}

/* ---------- Scadenze amministrative (§7.4) ---------- */

export type AdminType =
  | 'assicurazione'
  | 'bollo'
  | 'revisione'
  | 'serbatoio_gpl'
  | 'gomme_invernali'
  | 'gomme_estive'
  | 'altro';

export const ADMIN_TYPES: readonly AdminType[] = [
  'assicurazione',
  'bollo',
  'revisione',
  'serbatoio_gpl',
  'gomme_invernali',
  'gomme_estive',
  'altro',
];

export const ADMIN_LABELS: Record<AdminType, string> = {
  assicurazione: 'Assicurazione',
  bollo: 'Bollo',
  revisione: 'Revisione',
  serbatoio_gpl: 'Serbatoio GPL',
  gomme_invernali: 'Gomme invernali',
  gomme_estive: 'Gomme estive',
  altro: 'Altro',
};

/**
 * Le scadenze amministrative si leggono al femminile ("la scadenza": "Scaduta", "Fatta"), tranne
 * bollo e serbatoio GPL, che sono maschili ("Bollo: Scaduto", v1.6).
 */
export function adminFeminine(type: AdminType): boolean {
  return type !== 'bollo' && type !== 'serbatoio_gpl';
}

/**
 * I lavori si leggono come le scadenze ("Cinghia di distribuzione: Scaduta", come «Segna come fatta»),
 * tranne il tagliando, che resta «Scaduto» (SPEC P103).
 */
export function planFeminine(slot: ServiceSlot): boolean {
  return slot !== 'tagliando';
}

/** Ricorrenza predefinita in mesi (null = nessuna). */
export const ADMIN_DEFAULT_RECURRENCE: Record<AdminType, number | null> = {
  assicurazione: 12,
  bollo: 12,
  revisione: 24,
  serbatoio_gpl: GPL_TANK_MONTHS,
  gomme_invernali: 12,
  gomme_estive: 12,
  altro: null,
};

/* ---------- Cambio gomme (v1.1, SPEC.md §7.4) ---------- */

/** I due promemoria del cambio gomme: si creano insieme, per chi alterna estive e invernali. */
export type TyreType = 'gomme_invernali' | 'gomme_estive';

export const TYRE_TYPES: readonly TyreType[] = ['gomme_invernali', 'gomme_estive'];

export function isTyreType(type: AdminType): type is TyreType {
  return type === 'gomme_invernali' || type === 'gomme_estive';
}

/**
 * Date "entro il" proposte, regole generali italiane: obbligo di gomme invernali (o catene)
 * dal 15 novembre al 15 aprile dove previsto; le invernali si possono montare dal 15 ottobre e,
 * se hanno un codice di velocità più basso di quello del libretto, vanno tolte entro il 15 maggio.
 * Con il preavviso di 30 giorni l'avviso arriva verso metà ottobre e metà aprile.
 */
export const TYRE_DUE: Record<TyreType, { month: number; day: number }> = {
  gomme_invernali: { month: 11, day: 15 },
  gomme_estive: { month: 5, day: 15 },
};

/** Prossima data "entro il" del tipo di gomme, a partire da oggi (oggi compreso). */
export function nextTyreDue(type: TyreType, today: IsoDate): IsoDate {
  const { month, day } = TYRE_DUE[type];
  const year = Number(today.slice(0, 4));
  const pad = (n: number) => String(n).padStart(2, '0');
  const thisYear = `${year}-${pad(month)}-${pad(day)}` as IsoDate;
  return thisYear >= today ? thisYear : (`${year + 1}-${pad(month)}-${pad(day)}` as IsoDate);
}

export interface AdminSchedule {
  status: Exclude<DueStatus, 'probabile'>;
  dueToday: boolean;
  /** Giorni alla scadenza (negativo se superata). */
  daysLeft: number | null;
}

/** Scadenze che si ripetono così spesso (es. rata mensile dell'assicurazione) hanno un preavviso breve. */
export const SHORT_RECURRENCE_MAX_MONTHS = 2;
export const SHORT_DAYS_WARNING = 7;

/**
 * Giorni di preavviso di una scadenza amministrativa: 30, oppure 7 se si ripete ogni 1 o 2 mesi.
 * Con una rata mensile, 30 giorni di preavviso la terrebbero sempre "In arrivo".
 */
export function adminWarningDays(recurrenceMonths: number | null): number {
  return recurrenceMonths !== null && recurrenceMonths <= SHORT_RECURRENCE_MAX_MONTHS ? SHORT_DAYS_WARNING : DAYS_WARNING;
}

export function computeAdminSchedule(
  dueDate: IsoDate | null,
  today: IsoDate,
  recurrenceMonths: number | null = null,
): AdminSchedule {
  if (!dueDate) return { status: 'da_completare', dueToday: false, daysLeft: null };
  const daysLeft = daysBetween(today, dueDate);
  if (today > dueDate) return { status: 'scaduto', dueToday: false, daysLeft };
  if (today >= minusDays(dueDate, adminWarningDays(recurrenceMonths))) {
    return { status: 'in_arrivo', dueToday: today === dueDate, daysLeft };
  }
  return { status: 'ok', dueToday: false, daysLeft };
}

/** "ogni mese", "ogni 6 mesi", "ogni anno". */
export function describeRecurrence(months: number | null): string {
  if (months === null) return 'non si ripete';
  if (months === 1) return 'ogni mese';
  if (months === 12) return 'ogni anno';
  return `ogni ${months} mesi`;
}

/** "1 mese", "6 mesi". */
export function monthsText(months: number): string {
  return months === 1 ? '1 mese' : `${months} mesi`;
}

/** Ogni quanto si può pagare l'assicurazione: annuale, semestrale, trimestrale, mensile. */
export const INSURANCE_RECURRENCES = [12, 6, 3, 1] as const;

/**
 * Scelte per "Si paga" dell'assicurazione. Un valore diverso già salvato (es. 4 mesi, inserito
 * prima che ci fossero le scelte) resta tra le opzioni, così non si perde.
 */
export function insuranceRecurrenceOptions(current: string): { value: string; label: string }[] {
  const options = INSURANCE_RECURRENCES.map((m) => ({ value: String(m), label: capitalize(describeRecurrence(m)) }));
  const months = Number(current);
  if (current !== '' && Number.isInteger(months) && months > 0 && !options.some((o) => o.value === current)) {
    options.push({ value: current, label: capitalize(describeRecurrence(months)) });
  }
  return options;
}

export function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Prossima revisione dopo una revisione fatta: fine del mese di (data + 24 mesi). */
export function nextRevisionAfter(doneDate: IsoDate): IsoDate {
  return lastDayOfMonth(plusMonths(doneDate, 24));
}

/**
 * Revisione senza storico: la prima entro 4 anni dall'immatricolazione (fine mese), poi ogni 2 anni
 * nello stesso mese. Si propone la prima di queste date che sia ≥ oggi (da segnare come stimata).
 */
export function proposeRevision(registrationDate: IsoDate, today: IsoDate): IsoDate {
  let months = 48;
  let candidate = lastDayOfMonth(plusMonths(registrationDate, months));
  while (candidate < today) {
    months += 24;
    candidate = lastDayOfMonth(plusMonths(registrationDate, months));
  }
  return candidate;
}

/**
 * Auto nuova (v1.1, SPEC P47): scadenze certe dall'immatricolazione. Revisione: la prima, 4 anni dopo
 * (fine mese), se non è già passata; serbatoio GPL: 10 anni (collaudo = immatricolazione).
 * Per gli altri tipi, o se la prima revisione è passata, null (si fa come per un'auto usata).
 */
export function newCarDue(type: AdminType, registrationDate: IsoDate, today: IsoDate): IsoDate | null {
  if (type === 'revisione') {
    const first = lastDayOfMonth(plusMonths(registrationDate, 48));
    return first >= today ? first : null;
  }
  if (type === 'serbatoio_gpl') return gplTankDue(registrationDate);
  return null;
}

/** Scadenza del serbatoio GPL dalla data di collaudo o installazione. */
export function gplTankDue(testDate: IsoDate): IsoDate {
  return plusMonths(testDate, GPL_TANK_MONTHS);
}

/** Data di collaudo ricavata dalla scadenza del serbatoio (per mostrarla nel modulo). */
export function gplTankTestDate(dueDate: IsoDate): IsoDate {
  return plusMonths(dueDate, -GPL_TANK_MONTHS);
}

/**
 * Scadenza successiva proposta quando una scadenza viene segnata come pagata o fatta.
 * - Assicurazione, bollo, altro: scadenza precedente + ricorrenza (non la data di pagamento, P11).
 * - Revisione: fine mese di (data in cui è stata fatta + 24 mesi): una revisione in anticipo sposta il ciclo.
 * - Serbatoio GPL: data del nuovo collaudo + 120 mesi.
 */
export function proposeNextDue(
  type: AdminType,
  previousDue: IsoDate | null,
  doneDate: IsoDate,
  recurrenceMonths: number | null,
): IsoDate | null {
  switch (type) {
    case 'revisione':
      return nextRevisionAfter(doneDate);
    case 'serbatoio_gpl':
      return plusMonths(doneDate, recurrenceMonths ?? GPL_TANK_MONTHS);
    default:
      if (!recurrenceMonths) return null;
      return plusMonths(previousDue ?? doneDate, recurrenceMonths);
  }
}

/* ---------- Testi per l'utente ---------- */

function daysText(days: number): string {
  return days === 1 ? '1 giorno' : `${days} giorni`;
}

/** "tra 12 giorni" / "scade oggi" / "scaduta da 3 giorni" per una data. */
export function describeDate(dueDate: IsoDate, today: IsoDate, feminine = false): string {
  const days = daysBetween(today, dueDate);
  if (days === 0) return 'scade oggi';
  if (days < 0) return `${feminine ? 'scaduta' : 'scaduto'} da ${daysText(-days)}`;
  if (days <= 60) return `tra ${daysText(days)}`;
  return withArticle('il', dueDate);
}

/** Le gomme non "scadono": "da montare entro 12 giorni", "da montare entro oggi", "in ritardo di 3 giorni". */
export function describeTyreDate(dueDate: IsoDate, today: IsoDate): string {
  const days = daysBetween(today, dueDate);
  if (days === 0) return 'da montare entro oggi';
  if (days < 0) return `da montare, in ritardo di ${daysText(-days)}`;
  if (days <= 60) return `da montare entro ${daysText(days)}`;
  return `da montare entro ${withArticle('il', dueDate)}`;
}

/** Testo breve sullo stato di un piano, per gli elenchi. */
export function describePlan(schedule: PlanSchedule, today: IsoDate): string {
  const kmLeft = schedule.kmLeft;
  switch (schedule.status) {
    case 'da_completare':
      return "Da completare: indica l'ultima volta";
    case 'scaduto':
      if (schedule.dueDate !== null && today > schedule.dueDate) return describeDate(schedule.dueDate, today);
      return kmLeft !== null ? `km superati di ${groupThousands(-kmLeft)}` : 'scaduto';
    case 'probabile':
      return 'Forse hai già raggiunto i km: aggiornali';
    case 'in_arrivo':
    case 'ok': {
      if (schedule.dueToday) return 'scade oggi';
      const parts: string[] = [];
      if (schedule.dueDate !== null) parts.push(describeDate(schedule.dueDate, today));
      if (kmLeft !== null) parts.push(`mancano ${groupThousands(kmLeft)} km`);
      return parts.join(' o ');
    }
  }
}

/**
 * Spiegazione del calcolo: "Scade il 15/03/2027 o a 212.000 km; stima per i km: 18/01/2027".
 * La stima dei km si scrive solo se arriva prima della data: dopo, non cambia quando scade (22/12/2026).
 */
export function explainPlan(schedule: PlanSchedule): string {
  if (schedule.status === 'da_completare') {
    return "Per calcolare la scadenza serve sapere quando l'hai fatto l'ultima volta (la data e, se il lavoro è a km, i km).";
  }
  const parts: string[] = [];
  if (schedule.dueDate !== null) parts.push(withArticle('il', schedule.dueDate));
  if (schedule.dueKm !== null) parts.push(`a ${groupThousands(schedule.dueKm)} km`);
  let text = `Scade ${parts.join(' o ')}`;
  if (schedule.dueKm !== null) {
    text += schedule.estDueDate
      ? schedule.dueDate === null || schedule.estDueDate < schedule.dueDate
        ? `; stima per i km: ${formatDate(schedule.estDueDate)}`
        : ''
      : schedule.kmLeft !== null && schedule.kmLeft <= 0
        ? '; km già raggiunti'
        : '. Aggiorna i km di tanto in tanto: così ti dirò anche quando ci arrivi';
  }
  return `${text}.`;
}

/* ---------- Ordinamento (§6.2, S5) ---------- */

export interface SortableDue {
  status: DueStatus;
  /** Data di riferimento (D_eff, D_t o la data della scadenza); null se manca. */
  date: IsoDate | null;
  kmLeft: number | null;
}

/** Stato (scaduto → probabile → in arrivo → da completare → ok), poi la data più vicina, poi i km che mancano. */
export function compareDue(a: SortableDue, b: SortableDue): number {
  const byStatus = STATUS_ORDER[a.status] - STATUS_ORDER[b.status];
  if (byStatus !== 0) return byStatus;
  if (a.date !== b.date) {
    if (a.date === null) return 1;
    if (b.date === null) return -1;
    return a.date < b.date ? -1 : 1;
  }
  if (a.kmLeft !== b.kmLeft) {
    if (a.kmLeft === null) return 1;
    if (b.kmLeft === null) return -1;
    return a.kmLeft - b.kmLeft;
  }
  return 0;
}

/* ---------- Etichette e testi per le schermate ---------- */

/** Etichetta dello stato; `feminine` per le scadenze amministrative ("Scaduta"). */
export function statusLabel(status: DueStatus, options: { feminine?: boolean; dueToday?: boolean } = {}): string {
  const f = options.feminine === true;
  switch (status) {
    case 'scaduto':
      return f ? 'Scaduta' : 'Scaduto';
    case 'probabile':
      // Solo i lavori arrivano qui (le scadenze con la data non sono mai "probabili"): resta com'è.
      return 'Forse già raggiunto';
    case 'in_arrivo':
      return options.dueToday ? 'Scade oggi' : 'In arrivo';
    case 'da_completare':
      return 'Da completare';
    case 'ok':
      return 'OK';
  }
}

/** Testo breve di una scadenza amministrativa: "tra 12 giorni", "scaduta da 3 giorni", "il 31/03/2027 (stimata)". */
export function describeAdmin(
  schedule: AdminSchedule,
  dueDate: IsoDate | null,
  today: IsoDate,
  isEstimated: boolean,
  type: AdminType | null = null,
): string {
  if (schedule.status === 'da_completare' || dueDate === null) return 'Da completare: inserisci la data';
  const text = type !== null && isTyreType(type) ? describeTyreDate(dueDate, today) : describeDate(dueDate, today, type === null || adminFeminine(type));
  return isEstimated ? `${text} (data stimata, da confermare)` : text;
}

/** "Media: 19 km al giorno", per la Home: il periodo si legge in «Aggiorna km». */
export function describeRateShort(rate: KmRate): string {
  return `Media: ${groupThousands(Math.round(rate.kmPerDay))} km al giorno`;
}

/** "Media: 19 km al giorno (dal 01/12/2025 al 01/12/2026)." */
export function describeRate(rate: KmRate | null): string {
  if (!rate) return 'Media non disponibile: servono due letture dei km distanti almeno 30 giorni.';
  return `${describeRateShort(rate)} (${withArticle('dal', rate.from.date)} ${withArticle('al', rate.to.date)}).`;
}
