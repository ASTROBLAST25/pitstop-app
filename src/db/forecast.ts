/**
 * Dati dal database per la «Spesa prevista» (SPEC.md §7.7, P91). Per ogni auto: le scadenze con il loro
 * ultimo prezzo e i rifornimenti. I calcoli sono in src/domain/forecast.ts.
 */
import type { IsoDate } from '@/domain/clock';
import { deadlineTitle } from '@/domain/deadline';
import {
  adminNext,
  deadlinePrice,
  planNext,
  planPrice,
  tagliandoPrice,
  type FirstState,
  type ForecastSource,
  type ForecastVehicle,
  type PaidDeadline,
  type PricedService,
} from '@/domain/forecast';
import { fuelKindsFor } from '@/domain/fuel';
import type { AdminType } from '@/domain/schedule';
import { isInTagliando } from '@/domain/tagliando';
import type { FuelType } from '@/domain/vehicle';

import type { Db } from './database';
import { loadVehicleDues, type AdminDue, type NextDue, type PlanDue, type TagliandoDue, type Undated } from './dues';

/** Una voce della previsione, con la scadenza da cui viene (icona, nome e pagina da aprire). */
export interface DueForecastSource extends ForecastSource {
  due: NextDue;
  title: string;
}

export interface VehicleForecastData extends ForecastVehicle<DueForecastSource> {
  undated: Undated;
}

async function listPricedServices(db: Db, vehicleId: string): Promise<PricedService[]> {
  const rows = await db.getAllAsync<{ id: string; date: string; category: string; title: string; cost_cents: number }>(
    'SELECT id, date, category, title, cost_cents FROM service_records WHERE vehicle_id = ? AND cost_cents > 0',
    [vehicleId],
  );
  const links = await db.getAllAsync<{ service_id: string; id: string; name: string; category: string }>(
    `SELECT l.service_record_id AS service_id, p.id, p.name, p.category FROM service_record_plans l
     JOIN maintenance_plans p ON p.id = l.plan_id
     WHERE p.vehicle_id = ?`,
    [vehicleId],
  );
  return rows.map((r) => ({
    date: r.date,
    category: r.category,
    title: r.title,
    cents: r.cost_cents,
    plans: links.filter((l) => l.service_id === r.id).map(({ id, name, category }) => ({ id, name, category })),
  }));
}

async function listPaidDeadlines(db: Db, vehicleId: string): Promise<PaidDeadline[]> {
  const rows = await db.getAllAsync<{ type: AdminType; title: string | null; done_date: string; amount_cents: number | null }>(
    `SELECT type, title, done_date, amount_cents FROM admin_deadlines
     WHERE vehicle_id = ? AND status = 'fatta' AND done_date IS NOT NULL`,
    [vehicleId],
  );
  return rows.map((r) => ({ type: r.type, title: r.title, doneDate: r.done_date, cents: r.amount_cents }));
}

function firstState(status: NextDue['status']): FirstState {
  return status === 'scaduto' ? 'scaduta' : status === 'probabile' ? 'probabile' : 'futura';
}

function planSource(due: PlanDue | TagliandoDue, cents: number | null, kmPerDay: number | null): DueForecastSource {
  // Il tagliando vale con le sue date, non con quelle del pezzo messo peggio: si paga quando si fa.
  const own = due.kind === 'tagliando' ? due.group.tagliando : due;
  const { schedule, plan } = own;
  return {
    id: `${due.kind}-${due.id}`,
    vehicleId: plan.vehicleId,
    due,
    title: due.kind === 'tagliando' ? 'Tagliando' : plan.name,
    cents,
    first: {
      state: firstState(schedule.status),
      date: schedule.effectiveDate,
      estimated: schedule.effectiveDate !== schedule.dueDate,
    },
    next: planNext(plan, kmPerDay),
    nextEstimated: true,
  };
}

function adminSource(due: AdminDue, cents: number | null): DueForecastSource {
  const d = due.deadline;
  return {
    id: `scadenza-${d.id}`,
    vehicleId: d.vehicleId,
    due,
    title: deadlineTitle(d),
    cents,
    first: { state: firstState(due.status), date: d.dueDate, estimated: d.isEstimated },
    next: adminNext(d.type, d.recurrenceMonths),
    nextEstimated: d.isEstimated,
  };
}

export async function loadForecastData(db: Db, vehicleId: string, today: IsoDate): Promise<VehicleForecastData> {
  const [dues, services, paid, fuel, vehicle] = await Promise.all([
    loadVehicleDues(db, vehicleId, today),
    listPricedServices(db, vehicleId),
    listPaidDeadlines(db, vehicleId),
    db.getAllAsync<{ date: string; cents: number }>(
      'SELECT date, total_cents AS cents FROM fuel_entries WHERE vehicle_id = ?',
      [vehicleId],
    ),
    db.getFirstAsync<{ fuel_type: FuelType }>('SELECT fuel_type FROM vehicles WHERE id = ?', [vehicleId]),
  ]);
  const kmPerDay = dues.rate?.kmPerDay ?? null;
  const sources: DueForecastSource[] = [];
  for (const due of dues.grouped) {
    if (due.kind === 'scadenza') {
      if (due.status !== 'da_completare') sources.push(adminSource(due, deadlinePrice(due.deadline, paid, services)));
    } else if (due.kind === 'piano') {
      if (due.status !== 'da_completare') sources.push(planSource(due, planPrice(due.id, services), kmPerDay));
    } else if (due.group.tagliando.status !== 'da_completare') {
      // Anche i pezzi in pausa: negli interventi di prima c'erano.
      const members = new Set([
        ...due.group.members.map((m) => m.id),
        ...dues.inactivePlans.filter((p) => isInTagliando(p.serviceSlot)).map((p) => p.id),
      ]);
      sources.push(planSource(due, tagliandoPrice(due.id, members, services), kmPerDay));
    }
  }
  const noFuelLog = vehicle !== null && fuelKindsFor(vehicle.fuel_type).length === 0;
  // Un'auto passata ad «Altro» può avere vecchi rifornimenti: il suo carburante non si prevede più.
  return { id: vehicleId, sources, fuel: noFuelLog ? [] : fuel, noFuelLog, undated: dues.undated };
}
