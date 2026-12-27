/**
 * Dati del report PDF di un veicolo (v1.1, SPEC.md §9.5), letti dal database e calcolati a "oggi".
 * La pagina HTML si costruisce in src/domain/report.ts; stampa e condivisione in src/export/pdf.ts.
 */
import type { IsoDate } from '@/domain/clock';
import { costYearRange, yearCosts, type YearCosts } from '@/domain/costs';
import { fuelLogEnabled } from '@/domain/fuel';
import { reportFuelTotals, type ReportData, type ReportPayment } from '@/domain/report';
import { planFeminine, type AdminType } from '@/domain/schedule';

import { listCostEntries } from './costs';
import type { Db } from './database';
import { loadVehicleDues, planBase } from './dues';
import { listFuelEntries } from './fuel';
import { getCurrentKm } from './odometer';
import { listServiceRecords } from './services';
import { getVehicle } from './vehicles';

export async function loadReportData(db: Db, vehicleId: string, today: IsoDate): Promise<ReportData> {
  const vehicle = await getVehicle(db, vehicleId);
  if (!vehicle) throw new Error('Auto non trovata: forse è stata eliminata.');

  const [currentKm, services, dues, payments, fuelEntries, costEntries] = await Promise.all([
    getCurrentKm(db, vehicleId),
    listServiceRecords(db, vehicleId),
    loadVehicleDues(db, vehicleId, today),
    db.getAllAsync<{ type: AdminType; title: string | null; done_date: string | null; amount_cents: number | null }>(
      `SELECT type, title, done_date, amount_cents FROM admin_deadlines
       WHERE vehicle_id = ? AND status = 'fatta'
       ORDER BY done_date DESC, created_at DESC`,
      [vehicleId],
    ),
    listFuelEntries(db, vehicleId),
    listCostEntries(db, vehicleId),
  ]);

  // Costi: solo gli anni con almeno una spesa, dal più recente.
  const range = costYearRange(costEntries, Number(today.slice(0, 4)));
  const costs: YearCosts[] = [];
  for (let year = range.last; year >= range.first; year--) {
    const totals = yearCosts(costEntries, year);
    if (totals.count > 0) costs.push(totals);
  }

  return {
    today,
    vehicle: {
      name: vehicle.name,
      make: vehicle.make,
      model: vehicle.model,
      year: vehicle.year,
      fuelType: vehicle.fuelType,
      plate: vehicle.plate,
      registrationDate: vehicle.registrationDate,
      archived: vehicle.archived,
      photoFile: vehicle.photoFile,
    },
    currentKm,
    services: services.map((s) => ({
      date: s.date,
      km: s.km,
      category: s.category,
      title: s.title,
      workshop: s.workshop,
      costCents: s.costCents,
      notes: s.notes,
    })),
    plans: [
      ...dues.plans.map((d) => ({
        name: d.plan.name,
        feminine: planFeminine(d.plan.serviceSlot),
        intervalKm: d.plan.intervalKm,
        intervalMonths: d.plan.intervalMonths,
        active: true,
        base: d.schedule.base,
        schedule: d.schedule,
      })),
      ...dues.inactivePlans.map((plan) => ({
        name: plan.name,
        feminine: planFeminine(plan.serviceSlot),
        intervalKm: plan.intervalKm,
        intervalMonths: plan.intervalMonths,
        active: false,
        base: planBase(plan),
        schedule: null,
      })),
    ],
    deadlines: dues.deadlines.map((d) => ({
      type: d.deadline.type,
      title: d.deadline.title,
      dueDate: d.deadline.dueDate,
      isEstimated: d.deadline.isEstimated,
      recurrenceMonths: d.deadline.recurrenceMonths,
      schedule: d.schedule,
    })),
    payments: payments.map(
      (p): ReportPayment => ({ type: p.type, title: p.title, doneDate: p.done_date, amountCents: p.amount_cents }),
    ),
    fuel: {
      enabled: fuelLogEnabled(vehicle.fuelType),
      // listFuelEntries li dà dal più recente.
      firstDate: fuelEntries.at(-1)?.date ?? null,
      lastDate: fuelEntries[0]?.date ?? null,
      totals: reportFuelTotals(fuelEntries, vehicle.fuelType),
      entries: fuelEntries.map((f) => ({
        date: f.date,
        km: f.km,
        fuel: f.fuel,
        litersCl: f.litersCl,
        totalCents: f.totalCents,
        isFull: f.isFull,
        station: f.station,
      })),
    },
    costs,
  };
}
