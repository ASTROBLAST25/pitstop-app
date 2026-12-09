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
import { groupTagliando, type TagliandoGroup } from '@/domain/tagliando';
import {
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
  /** Quante voci sono "da completare" (piani e scadenze). */
  incompleteCount: number;
  /** Scadute, probabilmente raggiunte o in arrivo (il tagliando con i suoi piani conta una volta). */
  urgentCount: number;
  /** Le prossime 5 (escluse quelle da completare), per la Home: il tagliando è una voce sola. */
  next: NextDue[];
  /** Tutte le voci, ordinate per urgenza, con il tagliando come voce sola (scheda Scadenze, v1.1). */
  grouped: NextDue[];
  /** Quante manutenzioni e quante scadenze amministrative sono senza data ("da completare"). */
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

  const all: Due[] = [...plans, ...deadlines].sort(compareDue);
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
    incompleteCount: all.filter((d) => d.status === 'da_completare').length,
    urgentCount: grouped.filter((d) => URGENT.includes(d.status)).length,
    next: grouped.filter((d) => d.status !== 'da_completare').slice(0, 5),
    grouped,
    undated: {
      plans: plans.filter((d) => d.status === 'da_completare').length,
      deadlines: deadlines.filter((d) => d.status === 'da_completare').length,
    },
    kmStale: lastReadingDate !== null && daysBetween(lastReadingDate, today) > STALE_KM_DAYS,
    needsRate: plans.some((p) => p.plan.intervalKm !== null) && (km.rate === null || km.rate.kmPerDay <= 0),
  };
}

/** Solo il numero di scadenze urgenti (riquadro "Altri veicoli" della Home). */
export async function countUrgent(db: Db, vehicleId: string, today: IsoDate): Promise<number> {
  return (await loadVehicleDues(db, vehicleId, today)).urgentCount;
}

/* ---------- Scheda Scadenze divisa per urgenza (v1.1, SPEC.md P43) ---------- */

export interface DueSections {
  /** Scadute e probabilmente raggiunte. */
  now: NextDue[];
  /** In arrivo. */
  soon: NextDue[];
  /** A posto. */
  ok: NextDue[];
  /** Il tagliando quando è ancora senza data: si vede sopra la riga "senza data". */
  undatedTagliando: TagliandoDue | null;
}

/** Le voci (già in ordine di urgenza) divise in "Da fare ora", "Prossimamente", "Tutto a posto". */
export function dueSections(grouped: readonly NextDue[]): DueSections {
  const tagliando = grouped.find((d): d is TagliandoDue => d.kind === 'tagliando');
  return {
    now: grouped.filter((d) => d.status === 'scaduto' || d.status === 'probabile'),
    soon: grouped.filter((d) => d.status === 'in_arrivo'),
    ok: grouped.filter((d) => d.status === 'ok'),
    undatedTagliando: tagliando && tagliando.status === 'da_completare' ? tagliando : null,
  };
}

/** "12 manutenzioni senza data", "1 scadenza senza data"; null se non ce ne sono. */
export function undatedText(undated: { plans: number; deadlines: number }): string | null {
  const total = undated.plans + undated.deadlines;
  if (total === 0) return null;
  if (undated.deadlines === 0) return total === 1 ? '1 manutenzione senza data' : `${total} manutenzioni senza data`;
  return total === 1 ? '1 scadenza senza data' : `${total} scadenze senza data`;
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
  const when = whenText(d.dueDate, today, { feminine: true, tyres: isTyreType(d.type) });
  return d.isEstimated ? `${when} (stimata)` : when;
}
