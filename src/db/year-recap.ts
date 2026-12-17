/**
 * Dati dal database per «Il tuo anno con l'auto» (v1.6, SPEC.md P79). vehicleId null = tutti
 * i veicoli, anche quelli archiviati (come la scelta «Spese di» dei Costi).
 * Il calcolo è in src/domain/year-recap.ts.
 */
import type { IsoDate } from '@/domain/clock';
import type { FuelKind } from '@/domain/fuel';
import type { RecapFuelEntry, RecapVehicle, YearRecapInput } from '@/domain/year-recap';

import { listCostEntries } from './costs';
import type { Db } from './database';
import { listReadings } from './odometer';
import { listVehicles } from './vehicles';

export async function loadYearRecapData(
  db: Db,
  vehicleId: string | null,
): Promise<Omit<YearRecapInput, 'year' | 'today' | 'single'>> {
  const where = vehicleId === null ? '' : ' WHERE vehicle_id = ?';
  const params = vehicleId === null ? [] : [vehicleId];
  const all = await listVehicles(db);
  const chosen = vehicleId === null ? all : all.filter((v) => v.id === vehicleId);
  const vehicles: RecapVehicle[] = await Promise.all(
    chosen.map(async (v) => ({
      id: v.id,
      fuelType: v.fuelType,
      readings: (await listReadings(db, v.id)).map((r) => ({ id: r.id, date: r.date, km: r.km })),
    })),
  );
  const fuelRows = await db.getAllAsync<{
    id: string;
    vehicle_id: string;
    date: string;
    km: number;
    fuel: FuelKind;
    liters_cl: number;
    total_cents: number;
    is_full: number;
    missed_previous: number;
    station: string | null;
    created_at: string;
  }>(
    `SELECT id, vehicle_id, date, km, fuel, liters_cl, total_cents, is_full, missed_previous, station, created_at
     FROM fuel_entries${where}`,
    params,
  );
  const fuel: RecapFuelEntry[] = fuelRows.map((r) => ({
    id: r.id,
    vehicleId: r.vehicle_id,
    date: r.date,
    km: r.km,
    fuel: r.fuel,
    litersCl: r.liters_cl,
    totalCents: r.total_cents,
    isFull: r.is_full === 1,
    missedPrevious: r.missed_previous === 1,
    station: r.station,
    createdAt: r.created_at,
  }));
  const services = await db.getAllAsync<{ date: string }>(`SELECT date FROM service_records${where}`, params);
  return {
    vehicles,
    costs: await listCostEntries(db, vehicleId),
    fuel,
    serviceDates: services.map((s): IsoDate => s.date),
  };
}

/**
 * Anni in cui un veicolo ha dati (spese, rifornimenti, interventi o letture dei km fatte dopo
 * la creazione): servono alla notifica del 31/12, che conta solo le auto con dati nell'anno.
 */
export async function listActiveYears(db: Db, vehicleId: string): Promise<number[]> {
  const rows = await db.getAllAsync<{ y: string }>(
    `SELECT DISTINCT substr(date, 1, 4) AS y FROM (
       SELECT date FROM service_records WHERE vehicle_id = ?
       UNION ALL SELECT date FROM fuel_entries WHERE vehicle_id = ?
       UNION ALL SELECT done_date AS date FROM admin_deadlines
         WHERE vehicle_id = ? AND status = 'fatta' AND done_date IS NOT NULL AND amount_cents > 0
       UNION ALL SELECT date FROM odometer_readings WHERE vehicle_id = ? AND source = 'manuale'
     )`,
    [vehicleId, vehicleId, vehicleId, vehicleId],
  );
  return rows.map((r) => Number(r.y)).filter((y) => Number.isInteger(y));
}
