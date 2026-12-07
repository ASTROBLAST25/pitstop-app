/**
 * Riepilogo delle scadenze di un veicolo: legge piani, scadenze e letture e applica le regole
 * di domain/schedule.ts. Usato dalla scheda Scadenze e dalla Home.
 *
 * Va chiamato nel caricamento dei dati (con "oggi" passato da fuori), non durante il disegno
 * della schermata: così la data simulata e il cambio di giorno ricalcolano davvero gli stati.
 */
import type { IsoDate } from '@/domain/clock';
import type { AdminDeadline } from '@/domain/deadline';
import { manualBase } from '@/domain/plan';
import {
  chooseBase,
  compareDue,
  computeAdminSchedule,
  computePlanSchedule,
  daysBetween,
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

export interface VehicleDues {
  vehicleId: string;
  today: IsoDate;
  kmNow: number | null;
  lastReadingDate: IsoDate | null;
  rate: KmRate | null;
  /** Piani attivi, ordinati per urgenza. */
  plans: PlanDue[];
  /** Piani disattivati (nessuno stato), in fondo. */
  inactivePlans: PlanWithLastService[];
  /** Scadenze amministrative aperte, ordinate per urgenza. */
  deadlines: AdminDue[];
  /** Quante voci sono "da completare" (piani e scadenze). */
  incompleteCount: number;
  /** Scadute, probabilmente raggiunte o in arrivo. */
  urgentCount: number;
  /** Le prossime 5 (escluse quelle da completare), per la Home. */
  next: Due[];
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

  return {
    vehicleId,
    today,
    kmNow: km.kmNow,
    lastReadingDate,
    rate: km.rate,
    plans,
    inactivePlans: allPlans.filter((p) => !p.active),
    deadlines,
    incompleteCount: all.filter((d) => d.status === 'da_completare').length,
    urgentCount: all.filter((d) => URGENT.includes(d.status)).length,
    next: all.filter((d) => d.status !== 'da_completare').slice(0, 5),
    kmStale: lastReadingDate !== null && daysBetween(lastReadingDate, today) > STALE_KM_DAYS,
    needsRate: plans.some((p) => p.plan.intervalKm !== null) && (km.rate === null || km.rate.kmPerDay <= 0),
  };
}

/** Solo il numero di scadenze urgenti (riquadro "Altri veicoli" della Home). */
export async function countUrgent(db: Db, vehicleId: string, today: IsoDate): Promise<number> {
  return (await loadVehicleDues(db, vehicleId, today)).urgentCount;
}
