/**
 * Legge dal database i dati che servono per calcolare le notifiche (SPEC.md §7.5):
 * veicoli non archiviati, letture km, piani (con la base già scelta) e scadenze aperte. Con un
 * tagliando attivo e completo, lui e i suoi piani hanno un avviso solo, "Tagliando" (v1.1).
 * Il calcolo vero è in domain/notifications.ts.
 */
import { deadlineTitle } from '@/domain/deadline';
import type { NotificationVehicle } from '@/domain/notifications';
import { planFeminine } from '@/domain/schedule';
import { isInTagliando } from '@/domain/tagliando';

import type { Db } from './database';
import { listOpenDeadlines } from './deadlines';
import { planBase } from './dues';
import { listReadings } from './odometer';
import { listPlans } from './plans';
import { listVehicles } from './vehicles';
import { listActiveYears } from './year-recap';

export async function loadNotificationVehicles(db: Db): Promise<NotificationVehicle[]> {
  const vehicles = (await listVehicles(db)).filter((v) => !v.archived);
  return Promise.all(
    vehicles.map(async (vehicle) => {
      const [readings, plans, deadlines, activeYears] = await Promise.all([
        listReadings(db, vehicle.id),
        listPlans(db, vehicle.id),
        listOpenDeadlines(db, vehicle.id),
        listActiveYears(db, vehicle.id),
      ]);
      // Il tagliando del gruppo (come nelle Scadenze: il primo attivo "È il tagliando"), se completo.
      const tagliando = plans
        .filter((p) => p.active && p.serviceSlot === 'tagliando')
        .sort((a, b) => a.position - b.position)[0];
      const groupId = tagliando && planBase(tagliando) !== null ? tagliando.id : null;
      return {
        id: vehicle.id,
        name: vehicle.name,
        archived: vehicle.archived,
        activeYears,
        readings: readings.map((r) => ({ id: r.id, date: r.date, km: r.km })),
        plans: plans.map((plan) => ({
          id: plan.id,
          name: plan.name,
          active: plan.active,
          rule: { intervalKm: plan.intervalKm, intervalMonths: plan.intervalMonths },
          base: planBase(plan),
          feminine: planFeminine(plan.serviceSlot),
          tagliandoRole:
            groupId === null
              ? undefined
              : plan.id === groupId
                ? ('tagliando' as const)
                : isInTagliando(plan.serviceSlot)
                  ? ('membro' as const)
                  : undefined,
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
