/**
 * Contenuto dei file CSV dell'esportazione per Excel (SPEC.md §9.3): veicoli, interventi, piani,
 * scadenze e rifornimenti di TUTTI i veicoli, archiviati compresi. Ogni file ha la colonna
 * "Veicolo". Le foto non ci sono e il CSV non si può ripristinare (per quello c'è il backup).
 * Lo ZIP e la condivisione sono in src/export/csv.ts.
 */
import type { IsoDate } from '@/domain/clock';
import { withArticle } from '@/domain/format';
import { csvBool, csvDate, csvEuro, csvInt, csvScaled, csvText, toCsv } from '@/domain/csv';
import { deadlineTitle, doneVerb } from '@/domain/deadline';
import { FUEL_KIND_LABELS, pricePerLiterMilli, type FuelKind } from '@/domain/fuel';
import {
  ADMIN_LABELS,
  adminFeminine,
  computeAdminSchedule,
  computePlanSchedule,
  describeRecurrence,
  kmContextFrom,
  planFeminine,
  statusLabel,
  type AdminType,
} from '@/domain/schedule';
import { categoryLabel } from '@/domain/service';
import { FUEL_LABELS } from '@/domain/vehicle';

import type { Db } from './database';
import { planBase } from './dues';
import { listReadings } from './odometer';
import { listPlans } from './plans';
import { listVehicles } from './vehicles';

export interface CsvFile {
  name: string;
  text: string;
}

/** I cinque file, nell'ordine in cui finiscono nello ZIP. */
export async function buildCsvFiles(db: Db, today: IsoDate): Promise<CsvFile[]> {
  const vehicles = await listVehicles(db);
  const names = new Map(vehicles.map((v) => [v.id, v.name]));
  const order = new Map(vehicles.map((v, i) => [v.id, i]));
  const byVehicle = <T extends { vehicle_id: string }>(rows: T[]) =>
    [...rows].sort((a, b) => (order.get(a.vehicle_id) ?? 0) - (order.get(b.vehicle_id) ?? 0));
  const vehicleName = (id: string) => csvText(names.get(id) ?? '');

  // ------------------------------------------------------------ veicoli
  const veicoli = toCsv(
    ['Nome', 'Marca', 'Modello', 'Anno', 'Alimentazione', 'Targa', 'Immatricolazione', 'Km attuali', 'Archiviata', 'Note'],
    vehicles.map((v) => [
      csvText(v.name),
      csvText(v.make),
      csvText(v.model),
      csvInt(v.year),
      FUEL_LABELS[v.fuelType],
      csvText(v.plate),
      csvDate(v.registrationDate),
      csvInt(v.currentKm),
      csvBool(v.archived),
      csvText(v.notes),
    ]),
  );

  // ------------------------------------------------------------ interventi
  const services = await db.getAllAsync<{
    vehicle_id: string;
    date: string;
    km: number;
    category: string;
    title: string;
    workshop: string | null;
    cost_cents: number | null;
    notes: string | null;
    plans: string | null;
    photos: number;
  }>(
    `SELECT s.vehicle_id, s.date, s.km, s.category, s.title, s.workshop, s.cost_cents, s.notes,
       (SELECT group_concat(name, ', ') FROM (
          SELECT p.name FROM service_record_plans l JOIN maintenance_plans p ON p.id = l.plan_id
          WHERE l.service_record_id = s.id ORDER BY p.position, p.created_at)) AS plans,
       (SELECT COUNT(*) FROM attachments a WHERE a.service_record_id = s.id) AS photos
     FROM service_records s ORDER BY s.date, s.km, s.created_at`,
  );
  const interventi = toCsv(
    ['Auto', 'Data', 'Km', 'Gruppo', 'Descrizione', 'Officina', 'Costo (€)', 'Scadenze aggiornate', 'Foto', 'Note'],
    byVehicle(services).map((s) => [
      vehicleName(s.vehicle_id),
      csvDate(s.date),
      csvInt(s.km),
      categoryLabel(s.category),
      csvText(s.title),
      csvText(s.workshop),
      csvEuro(s.cost_cents),
      csvText(s.plans),
      csvInt(s.photos),
      csvText(s.notes),
    ]),
  );

  // ------------------------------------------------------------ piani (con la prossima scadenza calcolata a oggi)
  const planRows: string[][] = [];
  for (const vehicle of vehicles) {
    const [plans, readings] = await Promise.all([listPlans(db, vehicle.id), listReadings(db, vehicle.id)]);
    const km = kmContextFrom(readings);
    for (const plan of plans) {
      const base = planBase(plan);
      const schedule = plan.active ? computePlanSchedule(plan, base, km, today) : null;
      planRows.push([
        csvText(vehicle.name),
        csvText(plan.name),
        categoryLabel(plan.category),
        csvInt(plan.intervalKm),
        csvInt(plan.intervalMonths),
        csvDate(base?.date),
        csvInt(base?.km),
        csvDate(schedule?.dueDate),
        csvInt(schedule?.dueKm),
        csvDate(schedule?.estDueDate),
        schedule ? statusLabel(schedule.status, { feminine: planFeminine(plan.serviceSlot), dueToday: schedule.dueToday }) : 'In pausa',
        csvText(plan.notes),
      ]);
    }
  }
  const piani = toCsv(
    [
      'Auto',
      'Lavoro',
      'Gruppo',
      'Ogni km',
      'Ogni mesi',
      'Ultima volta',
      'Km ultima volta',
      'Scade il',
      'Scade a km',
      'Data stimata dei km',
      `Stato ${withArticle('al', today)}`,
      'Note',
    ],
    planRows,
  );

  // ------------------------------------------------------------ scadenze amministrative (aperte e storico)
  const deadlines = await db.getAllAsync<{
    vehicle_id: string;
    type: AdminType;
    title: string | null;
    due_date: string | null;
    recurrence_months: number | null;
    is_estimated: number;
    status: 'aperta' | 'fatta';
    done_date: string | null;
    amount_cents: number | null;
    notes: string | null;
  }>(
    `SELECT vehicle_id, type, title, due_date, recurrence_months, is_estimated, status, done_date, amount_cents, notes
     FROM admin_deadlines ORDER BY type, COALESCE(done_date, due_date), created_at`,
  );
  const scadenze = toCsv(
    ['Auto', 'Tipo', 'Descrizione', 'Scadenza', 'Data stimata', 'Si ripete', 'Stato', 'Pagata o fatta il', 'Importo (€)', 'Note'],
    byVehicle(deadlines).map((d) => {
      let state: string;
      if (d.status === 'fatta') state = doneVerb(d.type).past;
      else {
        const schedule = computeAdminSchedule(d.due_date, today, d.recurrence_months);
        state = statusLabel(schedule.status, { feminine: adminFeminine(d.type), dueToday: schedule.dueToday });
      }
      return [
        vehicleName(d.vehicle_id),
        ADMIN_LABELS[d.type],
        csvText(deadlineTitle({ type: d.type, title: d.title })),
        csvDate(d.due_date),
        csvBool(d.is_estimated === 1),
        describeRecurrence(d.recurrence_months),
        state,
        csvDate(d.done_date),
        csvEuro(d.amount_cents),
        csvText(d.notes),
      ];
    }),
  );

  // ------------------------------------------------------------ rifornimenti
  const fuel = await db.getAllAsync<{
    vehicle_id: string;
    date: string;
    km: number;
    fuel: FuelKind;
    liters_cl: number;
    total_cents: number;
    is_full: number;
    missed_previous: number;
    station: string | null;
    notes: string | null;
  }>(
    `SELECT vehicle_id, date, km, fuel, liters_cl, total_cents, is_full, missed_previous, station, notes
     FROM fuel_entries ORDER BY date, km, created_at`,
  );
  const rifornimenti = toCsv(
    [
      'Auto',
      'Data',
      'Km',
      'Carburante',
      'Litri',
      'Importo (€)',
      'Prezzo al litro (€)',
      'Pieno',
      'Rifornimento saltato prima',
      'Distributore',
      'Note',
    ],
    byVehicle(fuel).map((f) => [
      vehicleName(f.vehicle_id),
      csvDate(f.date),
      csvInt(f.km),
      FUEL_KIND_LABELS[f.fuel],
      csvScaled(f.liters_cl, 2),
      csvEuro(f.total_cents),
      csvScaled(pricePerLiterMilli(f.total_cents, f.liters_cl), 3),
      csvBool(f.is_full === 1),
      csvBool(f.missed_previous === 1),
      csvText(f.station),
      csvText(f.notes),
    ]),
  );

  return [
    { name: 'auto.csv', text: veicoli },
    { name: 'interventi.csv', text: interventi },
    { name: 'lavori.csv', text: piani },
    { name: 'scadenze.csv', text: scadenze },
    { name: 'rifornimenti.csv', text: rifornimenti },
  ];
}
