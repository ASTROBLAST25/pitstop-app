/**
 * Legge dal database i dati che servono per calcolare le notifiche (SPEC.md §7.5):
 * veicoli non archiviati, letture km, piani (con la base già scelta) e scadenze aperte. I piani
 * "a ogni tagliando" di un'auto con il tagliando attivo non hanno avvisi propri (v1.1).
 * Il calcolo vero è in domain/notifications.ts.
 */
import { deadlineTitle } from '@/domain/deadline';
import type { NotificationVehicle } from '@/domain/notifications';

import type { Db } from './database';
import { listOpenDeadlines } from './deadlines';
import { planBase } from './dues';
import { listReadings } from './odometer';
import { listPlans } from './plans';
import { listVehicles } from './vehicles';

export async function loadNotificationVehicles(db: Db): Promise<NotificationVehicle[]> {
  const vehicles = (await listVehicles(db)).filter((v) => !v.archived);
  return Promise.all(
    vehicles.map(async (vehicle) => {
      const [readings, plans, deadlines] = await Promise.all([
        listReadings(db, vehicle.id),
        listPlans(db, vehicle.id),
        listOpenDeadlines(db, vehicle.id),
      ]);
      // Un tagliando attivo con l'ultima volta nota: i piani "a ogni tagliando" non avvisano da soli.
      const tagliandoNotifies = plans.some((p) => p.active && p.serviceSlot === 'tagliando' && planBase(p) !== null);
      return {
        id: vehicle.id,
        name: vehicle.name,
        archived: vehicle.archived,
        readings: readings.map((r) => ({ id: r.id, date: r.date, km: r.km })),
        plans: plans.map((plan) => ({
          id: plan.id,
          name: plan.name,
          active: plan.active,
          rule: { intervalKm: plan.intervalKm, intervalMonths: plan.intervalMonths },
          base: planBase(plan),
          coveredByTagliando: tagliandoNotifies && plan.serviceSlot === 'ogni',
        })),
        deadlines: deadlines.map((d) => ({
          id: d.id,
          type: d.type,
          title: deadlineTitle(d),
          dueDate: d.dueDate,
          isEstimated: d.isEstimated,
          recurrenceMonths: d.recurrenceMonths,
        })),
      };
    }),
  );
}
