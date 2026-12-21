/**
 * Riepilogo delle scadenze di un veicolo: legge piani, scadenze e letture e applica le regole
 * di domain/schedule.ts. Usato dalla scheda Scadenze e dalla Home.
 *
 * Va chiamato nel caricamento dei dati (con "oggi" passato da fuori), non durante il disegno
 * della schermata: così la data simulata e il cambio di giorno ricalcolano davvero gli stati.
 */
import type { IsoDate } from '@/domain/clock';
import type { AdminDeadline } from '@/domain/deadline';
import { planSummary, whenText } from '@/domain/due-text';
import { manualBase } from '@/domain/plan';
import { groupTagliando, setupPlanQuestions, type TagliandoGroup } from '@/domain/tagliando';
import {
  adminFeminine,
  chooseBase,
  compareDue,
  computeAdminSchedule,
  computePlanSchedule,
  daysBetween,
  isTyreType,
  kmContextFrom,
  STALE_KM_DAYS,
  type AdminSchedule,
  type DueStatus,
  type KmRate,
  type PlanBase,
  type PlanSchedule,
} from '@/domain/schedule';

import type { Db } from './database';
import { listOpenDeadlines } from './deadlines';
import { listReadings } from './odometer';
import { listPlans, type PlanWithLastService } from './plans';

export interface PlanDue {
  kind: 'piano';
  id: string;
  plan: PlanWithLastService;
  schedule: PlanSchedule;
  status: DueStatus;
  /** Data di riferimento per l'ordinamento (D_eff). */
  date: IsoDate | null;
  kmLeft: number | null;
}

export interface AdminDue {
  kind: 'scadenza';
  id: string;
  deadline: AdminDeadline;
  schedule: AdminSchedule;
  status: DueStatus;
  date: IsoDate | null;
  kmLeft: null;
}

export type Due = PlanDue | AdminDue;

/**
 * Il tagliando come voce sola (v1.1, SPEC.md §6.2 S1 e §9.7): stato, data e km sono quelli del
 * piano messo peggio tra il tagliando e i suoi piani (group.lead).
 */
export interface TagliandoDue {
  kind: 'tagliando';
  /** L'id del piano "È il tagliando". */
  id: string;
  group: TagliandoGroup<PlanDue>;
  status: DueStatus;
  date: IsoDate | null;
  kmLeft: number | null;
}

/** Una voce della Home e del widget. */
export type NextDue = Due | TagliandoDue;

export interface VehicleDues {
  vehicleId: string;
  today: IsoDate;
  kmNow: number | null;
  lastReadingDate: IsoDate | null;
  rate: KmRate | null;
  /** Piani attivi, ordinati per urgenza. */
  plans: PlanDue[];
  /** Il tagliando con i suoi piani (null se l'auto non ha un piano attivo "È il tagliando"). */
  tagliando: TagliandoGroup<PlanDue> | null;
  /** I piani attivi fuori dal tagliando ("Altra manutenzione"), ordinati per urgenza. */
  otherPlans: PlanDue[];
  /** Piani disattivati (nessuno stato), in fondo. */
  inactivePlans: PlanWithLastService[];
  /** Scadenze amministrative aperte, ordinate per urgenza. */
  deadlines: AdminDue[];
  /**
   * Quante voci sono "da completare" (piani e scadenze), contate come le chiede «Completa»: il
   * tagliando senza data conta una volta, con i lavori che si fanno ogni volta (v1.1, P49).
   */
  incompleteCount: number;
  /** Scadute, probabilmente raggiunte o in arrivo (il tagliando con i suoi piani conta una volta). */
  urgentCount: number;
  /** Le prossime 5 (escluse quelle da completare), per la Home: il tagliando è una voce sola. */
  next: NextDue[];
  /** Tutte le voci, ordinate per urgenza, con il tagliando come voce sola (scheda Scadenze, v1.1). */
  grouped: NextDue[];
  /** Quante manutenzioni e quante scadenze amministrative sono senza data, contate come incompleteCount. */
  undated: { plans: number; deadlines: number };
  /** Km non aggiornati da più di 30 giorni. */
  kmStale: boolean;
  /** Ci sono piani a km attivi ma la media non è disponibile. */
  needsRate: boolean;
}

export const URGENT: readonly DueStatus[] = ['scaduto', 'probabile', 'in_arrivo'];

/** Base del piano: la più recente tra l'ultima esecuzione inserita a mano e l'ultimo intervento collegato. */
export function planBase(plan: PlanWithLastService): PlanBase | null {
  const service = plan.lastService ? { date: plan.lastService.date, km: plan.lastService.km, source: 'intervento' as const } : null;
  return chooseBase(manualBase(plan), service);
}

export async function loadVehicleDues(db: Db, vehicleId: string, today: IsoDate): Promise<VehicleDues> {
  const [readings, allPlans, open] = await Promise.all([
    listReadings(db, vehicleId),
    listPlans(db, vehicleId),
    listOpenDeadlines(db, vehicleId),
  ]);
  const km = kmContextFrom(readings);

  const plans: PlanDue[] = allPlans
    .filter((p) => p.active)
    .map((plan) => {
      const schedule = computePlanSchedule(plan, planBase(plan), km, today);
      return {
        kind: 'piano' as const,
        id: plan.id,
        plan,
        schedule,
        status: schedule.status,
        date: schedule.effectiveDate,
        kmLeft: schedule.kmLeft,
      };
    })
    .sort(compareDue);

  const deadlines: AdminDue[] = open
    .map((deadline) => {
      const schedule = computeAdminSchedule(deadline.dueDate, today, deadline.recurrenceMonths);
      return {
        kind: 'scadenza' as const,
        id: deadline.id,
        deadline,
        schedule,
        status: schedule.status,
        date: deadline.dueDate,
        kmLeft: null,
      };
    })
    .sort(compareDue);

  const lastReadingDate = km.last?.date ?? null;

  // Home e widget: il tagliando e i suoi piani diventano una voce sola.
  const { group, others } = groupTagliando(plans);
  const grouped: NextDue[] = [...others, ...deadlines];
  if (group) {
    grouped.push({
      kind: 'tagliando',
      id: group.tagliando.id,
      group,
      status: group.lead.status,
      date: group.lead.date,
      kmLeft: group.lead.kmLeft,
    });
  }
  grouped.sort(compareDue);

  // Senza data, come le chiede «Completa» (configura/[vehicleId].tsx): il tagliando una volta sola.
  const undatedPlans = setupPlanQuestions(
    plans.map((p) => p.plan),
    plans.filter((p) => p.status === 'da_completare').map((p) => p.plan),
    false,
  ).asked.length;
  const undatedDeadlines = deadlines.filter((d) => d.status === 'da_completare').length;

  return {
    vehicleId,
    today,
    kmNow: km.kmNow,
    lastReadingDate,
    rate: km.rate,
    plans,
    tagliando: group,
    otherPlans: others,
    inactivePlans: allPlans.filter((p) => !p.active),
    deadlines,
    incompleteCount: undatedPlans + undatedDeadlines,
    urgentCount: grouped.filter((d) => URGENT.includes(d.status)).length,
    next: grouped.filter((d) => d.status !== 'da_completare').slice(0, 5),
    grouped,
    undated: { plans: undatedPlans, deadlines: undatedDeadlines },
    kmStale: lastReadingDate !== null && daysBetween(lastReadingDate, today) > STALE_KM_DAYS,
    needsRate: plans.some((p) => p.plan.intervalKm !== null) && (km.rate === null || km.rate.kmPerDay <= 0),
  };
}

/** Solo il numero di scadenze urgenti (riquadro "Altri veicoli" della Home). */
export async function countUrgent(db: Db, vehicleId: string, today: IsoDate): Promise<number> {
  return (await loadVehicleDues(db, vehicleId, today)).urgentCount;
}

/* ---------- Scheda Scadenze: «Prossima» e «Dopo» (v1.1, SPEC.md P49) ---------- */

export interface DueLayout {
  /** La voce più urgente (la scaduta, se ce n'è una, altrimenti la data più vicina): il riquadro «Prossima». */
  next: NextDue | null;
  /** Le altre scadute o probabilmente raggiunte, quando lo è anche la prossima: "e altre N scadute". */
  overdue: NextDue[];
  /** Tutte le altre con una data, dalla più vicina alla più lontana, poi il tagliando senza data: «Dopo». */
  later: NextDue[];
}

function isLate(d: NextDue): boolean {
  return d.status === 'scaduto' || d.status === 'probabile';
}

/** Per data (le voci senza data in fondo); a parità, per urgenza. */
function byDate(a: NextDue, b: NextDue): number {
  if (a.date !== b.date) {
    if (a.date === null) return 1;
    if (b.date === null) return -1;
    return a.date < b.date ? -1 : 1;
  }
  return compareDue(a, b);
}

/** Le voci (già in ordine di urgenza) per la scheda Scadenze. Quelle "da completare" stanno nella riga in fondo. */
export function dueLayout(grouped: readonly NextDue[]): DueLayout {
  const dated = grouped.filter((d) => d.status !== 'da_completare');
  const next = dated[0] ?? null;
  const overdue = next && isLate(next) ? dated.slice(1).filter(isLate) : [];
  const later = dated.slice(1).filter((d) => !overdue.includes(d)).sort(byDate);
  // Il tagliando senza data resta in fondo a «Poi»: così si apre la sua pagina e «Modifica il
  // tagliando» anche prima di dargli la data (v1.1, P50; scelta dell'utente del 09/12/2026).
  const undatedTagliando = grouped.filter((d) => d.kind === 'tagliando' && d.status === 'da_completare');
  return { next, overdue, later: [...later, ...undatedTagliando] };
}

/** La prossima è vicina (scaduta, probabilmente raggiunta o in arrivo): il riquadro mostra il pulsante. */
export function isNear(due: NextDue): boolean {
  return URGENT.includes(due.status);
}

/**
 * La riga in fondo e l'avviso in Home: "3 voci senza data" e sotto cosa serve. Le scadenze si
 * chiedono "quando scadono", le manutenzioni "quando le hai fatte". Null se non ce ne sono.
 */
export function undatedText(undated: { plans: number; deadlines: number }): { title: string; caption: string } | null {
  const total = undated.plans + undated.deadlines;
  if (total === 0) return null;
  const title = total === 1 ? '1 voce senza data' : `${total} voci senza data`;
  // Con una voce sola, al singolare (scelta dell'utente del 13/12/2026).
  const caption =
    undated.deadlines === 0
      ? total === 1
        ? "Dimmi quando l'hai fatta l'ultima volta"
        : "Dimmi quando le hai fatte l'ultima volta"
      : undated.plans === 0
        ? total === 1
          ? 'Dimmi quando scade'
          : 'Dimmi quando scadono'
        : "Dimmi quando le hai fatte l'ultima volta e quando scadono";
  return { title, caption };
}

/**
 * Il testo sotto il nome, con quanto manca e la data insieme (come nel widget):
 * "tra 23 giorni · 01/01/2027 o tra 8.000 km", "tra 8 giorni · 17/12/2026 (stimata)".
 * Per il tagliando quello del piano messo peggio ("Filtro aria: scaduto da 5 giorni · …").
 */
export function nextDueSummary(due: NextDue, today: IsoDate): string {
  if (due.kind === 'tagliando') {
    const { lead, tagliando } = due.group;
    if (lead.status === 'da_completare') return "manca l'ultima volta";
    const summary = planSummary(lead.schedule, today);
    return lead === tagliando ? summary : `${lead.plan.name}: ${summary}`;
  }
  if (due.kind === 'piano') {
    return due.status === 'da_completare' ? "manca l'ultima volta" : planSummary(due.schedule, today);
  }
  const d = due.deadline;
  if (d.dueDate === null) return 'manca la data';
  const when = whenText(d.dueDate, today, { feminine: adminFeminine(d.type), tyres: isTyreType(d.type) });
  return d.isEstimated ? `${when} (stimata)` : when;
}
