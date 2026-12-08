/**
 * Spese dal database, per il riepilogo dei costi (SPEC.md §7.7, S11, P18).
 *
 * - Interventi con un costo maggiore di zero, alla data dell'intervento.
 * - Rifornimenti, alla data del rifornimento.
 * - Scadenze pagate o fatte con un importo maggiore di zero, alla data di pagamento
 *   (non a quella di scadenza). Le revisioni inserite solo per lo storico non hanno importo.
 * - vehicleId null = tutti i veicoli, anche quelli archiviati.
 * I totali si calcolano in src/domain/costs.ts.
 */
import {
  adminCostCategory,
  fuelCostLabel,
  serviceCostCategory,
  type CostEntry,
} from '@/domain/costs';
import { deadlineTitle } from '@/domain/deadline';
import type { FuelKind } from '@/domain/fuel';
import type { AdminType } from '@/domain/schedule';

import type { Db } from './database';

export async function listCostEntries(db: Db, vehicleId: string | null): Promise<CostEntry[]> {
  const where = vehicleId === null ? '' : ' AND vehicle_id = ?';
  const params = vehicleId === null ? [] : [vehicleId];

  const services = await db.getAllAsync<{
    id: string;
    vehicle_id: string;
    date: string;
    category: string;
    title: string;
    cost_cents: number;
  }>(`SELECT id, vehicle_id, date, category, title, cost_cents FROM service_records WHERE cost_cents > 0${where}`, params);

  const fuel = await db.getAllAsync<{
    id: string;
    vehicle_id: string;
    date: string;
    fuel: FuelKind;
    liters_cl: number;
    total_cents: number;
  }>(`SELECT id, vehicle_id, date, fuel, liters_cl, total_cents FROM fuel_entries WHERE total_cents > 0${where}`, params);

  const deadlines = await db.getAllAsync<{
    id: string;
    vehicle_id: string;
    type: AdminType;
    title: string | null;
    done_date: string;
    amount_cents: number;
  }>(
    `SELECT id, vehicle_id, type, title, done_date, amount_cents FROM admin_deadlines
     WHERE status = 'fatta' AND done_date IS NOT NULL AND amount_cents > 0${where}`,
    params,
  );

  return [
    ...services.map(
      (r): CostEntry => ({
        source: 'intervento',
        id: r.id,
        vehicleId: r.vehicle_id,
        date: r.date,
        category: serviceCostCategory(r.category),
        cents: r.cost_cents,
        label: r.title,
      }),
    ),
    ...fuel.map(
      (r): CostEntry => ({
        source: 'rifornimento',
        id: r.id,
        vehicleId: r.vehicle_id,
        date: r.date,
        category: 'carburante',
        cents: r.total_cents,
        label: fuelCostLabel(r.fuel, r.liters_cl),
      }),
    ),
    ...deadlines.map(
      (r): CostEntry => ({
        source: 'scadenza',
        id: r.id,
        vehicleId: r.vehicle_id,
        date: r.done_date,
        category: adminCostCategory(r.type),
        cents: r.amount_cents,
        label: deadlineTitle({ type: r.type, title: r.title }),
      }),
    ),
  ];
}
