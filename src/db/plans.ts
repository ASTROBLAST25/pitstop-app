/**
 * Piani di manutenzione nel database (SPEC.md §5.3, tabelle maintenance_plans e service_record_plans).
 *
 * - La base del piano è la più recente tra l'"ultima esecuzione" inserita a mano (baseline) e
 *   l'ultimo intervento collegato: qui si legge l'intervento, la scelta è in domain/schedule.ts.
 * - Eliminare un intervento toglie anche il collegamento (a cascata): il piano ricalcola la base.
 */
import { nowTimestamp } from '@/domain/clock';
import type { MaintenancePlan, PlanInput } from '@/domain/plan';
import type { ServiceCategory } from '@/domain/service';
import type { TemplatePlan } from '@/domain/templates';

import type { Db } from './database';
import { newId } from './ids';

interface PlanRow {
  id: string;
  vehicle_id: string;
  name: string;
  category: ServiceCategory;
  interval_km: number | null;
  interval_months: number | null;
  baseline_date: string | null;
  baseline_km: number | null;
  active: number;
  template_item_key: string | null;
  notes: string | null;
  position: number;
  created_at: string;
  updated_at: string;
}

function toPlan(row: PlanRow): MaintenancePlan {
  return {
    id: row.id,
    vehicleId: row.vehicle_id,
    name: row.name,
    category: row.category,
    intervalKm: row.interval_km,
    intervalMonths: row.interval_months,
    baselineDate: row.baseline_date,
    baselineKm: row.baseline_km,
    active: row.active === 1,
    templateItemKey: row.template_item_key,
    notes: row.notes,
    position: row.position,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export interface LinkedService {
  id: string;
  date: string;
  km: number;
  title: string;
}

export interface PlanWithLastService extends MaintenancePlan {
  /** L'intervento collegato più recente (per data, poi km), se c'è. */
  lastService: LinkedService | null;
}

const LAST_SERVICE_SQL = `
  SELECT p.*, s.id AS ls_id, s.date AS ls_date, s.km AS ls_km, s.title AS ls_title
  FROM maintenance_plans p
  LEFT JOIN service_records s ON s.id = (
    SELECT s2.id FROM service_record_plans l JOIN service_records s2 ON s2.id = l.service_record_id
    WHERE l.plan_id = p.id
    ORDER BY s2.date DESC, s2.km DESC
    LIMIT 1
  )`;

type PlanWithLastRow = PlanRow & { ls_id: string | null; ls_date: string | null; ls_km: number | null; ls_title: string | null };

function toPlanWithLast(row: PlanWithLastRow): PlanWithLastService {
  return {
    ...toPlan(row),
    lastService:
      row.ls_id !== null ? { id: row.ls_id, date: row.ls_date as string, km: row.ls_km as number, title: row.ls_title as string } : null,
  };
}

/** Piani del veicolo (attivi e disattivati) nell'ordine di creazione, con l'ultimo intervento collegato. */
export async function listPlans(db: Db, vehicleId: string): Promise<PlanWithLastService[]> {
  const rows = await db.getAllAsync<PlanWithLastRow>(`${LAST_SERVICE_SQL} WHERE p.vehicle_id = ? ORDER BY p.position, p.created_at`, [
    vehicleId,
  ]);
  return rows.map(toPlanWithLast);
}

export async function getPlan(db: Db, id: string): Promise<PlanWithLastService | null> {
  const row = await db.getFirstAsync<PlanWithLastRow>(`${LAST_SERVICE_SQL} WHERE p.id = ?`, [id]);
  return row ? toPlanWithLast(row) : null;
}

/** Storico: gli interventi collegati al piano, dal più recente. */
export async function listPlanServices(db: Db, planId: string): Promise<LinkedService[]> {
  return db.getAllAsync<LinkedService>(
    `SELECT s.id, s.date, s.km, s.title FROM service_record_plans l JOIN service_records s ON s.id = l.service_record_id
     WHERE l.plan_id = ? ORDER BY s.date DESC, s.km DESC`,
    [planId],
  );
}

/** Piani eseguiti da un intervento (id e nome), per il dettaglio e il modulo. */
export async function listServicePlans(db: Db, serviceRecordId: string): Promise<{ id: string; name: string }[]> {
  return db.getAllAsync<{ id: string; name: string }>(
    `SELECT p.id, p.name FROM service_record_plans l JOIN maintenance_plans p ON p.id = l.plan_id
     WHERE l.service_record_id = ? ORDER BY p.position, p.created_at`,
    [serviceRecordId],
  );
}

async function nextPosition(db: Db, vehicleId: string): Promise<number> {
  const row = await db.getFirstAsync<{ next: number }>(
    'SELECT COALESCE(MAX(position), -1) + 1 AS next FROM maintenance_plans WHERE vehicle_id = ?',
    [vehicleId],
  );
  return row?.next ?? 0;
}

async function insertPlan(
  db: Db,
  vehicleId: string,
  input: PlanInput,
  extra: { position: number; templateItemKey: string | null; active: boolean },
): Promise<string> {
  const id = newId();
  const stamp = nowTimestamp();
  await db.runAsync(
    `INSERT INTO maintenance_plans (id, vehicle_id, name, category, interval_km, interval_months, baseline_date, baseline_km,
       active, template_item_key, notes, position, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      vehicleId,
      input.name,
      input.category,
      input.intervalKm,
      input.intervalMonths,
      input.baselineDate,
      input.baselineKm,
      extra.active ? 1 : 0,
      extra.templateItemKey,
      input.notes,
      extra.position,
      stamp,
      stamp,
    ],
  );
  return id;
}

export async function createPlan(db: Db, vehicleId: string, input: PlanInput): Promise<string> {
  return insertPlan(db, vehicleId, input, { position: await nextPosition(db, vehicleId), templateItemKey: null, active: true });
}

/** Piani del modello, tutti "da completare" (senza ultima esecuzione). Da chiamare dentro una transazione. */
export async function insertTemplatePlans(db: Db, vehicleId: string, plans: readonly TemplatePlan[]): Promise<void> {
  let position = await nextPosition(db, vehicleId);
  for (const plan of plans) {
    await insertPlan(
      db,
      vehicleId,
      {
        name: plan.name,
        category: plan.category as ServiceCategory,
        intervalKm: plan.intervalKm,
        intervalMonths: plan.intervalMonths,
        baselineDate: null,
        baselineKm: null,
        notes: plan.note,
      },
      { position: position++, templateItemKey: plan.key, active: true },
    );
  }
}

export async function updatePlan(db: Db, id: string, input: PlanInput): Promise<void> {
  const result = await db.runAsync(
    `UPDATE maintenance_plans SET name = ?, category = ?, interval_km = ?, interval_months = ?, baseline_date = ?,
       baseline_km = ?, notes = ?, updated_at = ?
     WHERE id = ?`,
    [
      input.name,
      input.category,
      input.intervalKm,
      input.intervalMonths,
      input.baselineDate,
      input.baselineKm,
      input.notes,
      nowTimestamp(),
      id,
    ],
  );
  if (result.changes === 0) throw new Error('Questo piano non esiste più.');
}

/** Solo l'ultima esecuzione (procedura guidata). */
export async function setPlanBaseline(db: Db, id: string, baseline: { date: string; km: number | null } | null): Promise<void> {
  await db.runAsync('UPDATE maintenance_plans SET baseline_date = ?, baseline_km = ?, updated_at = ? WHERE id = ?', [
    baseline?.date ?? null,
    baseline?.km ?? null,
    nowTimestamp(),
    id,
  ]);
}

export async function setPlanActive(db: Db, id: string, active: boolean): Promise<void> {
  await db.runAsync('UPDATE maintenance_plans SET active = ?, updated_at = ? WHERE id = ?', [active ? 1 : 0, nowTimestamp(), id]);
}

/** Elimina il piano; gli interventi restano, perdono solo il collegamento. */
export async function deletePlan(db: Db, id: string): Promise<void> {
  await db.runAsync('DELETE FROM maintenance_plans WHERE id = ?', [id]);
}

/**
 * Copia i piani di un altro veicolo, senza ultima esecuzione (sono "da completare").
 * Restituisce quanti piani sono stati copiati.
 */
export async function copyPlans(db: Db, fromVehicleId: string, toVehicleId: string, planIds: readonly string[]): Promise<number> {
  let copied = 0;
  await db.transaction(async (tx) => {
    const source = (await listPlans(tx, fromVehicleId)).filter((p) => planIds.includes(p.id));
    let position = await nextPosition(tx, toVehicleId);
    for (const plan of source) {
      await insertPlan(
        tx,
        toVehicleId,
        {
          name: plan.name,
          category: plan.category,
          intervalKm: plan.intervalKm,
          intervalMonths: plan.intervalMonths,
          baselineDate: null,
          baselineKm: null,
          notes: plan.notes,
        },
        { position: position++, templateItemKey: plan.templateItemKey, active: true },
      );
      copied += 1;
    }
  });
  return copied;
}

/**
 * Sostituisce i piani collegati a un intervento. Accetta solo piani dello stesso veicolo.
 * Da chiamare dentro la transazione che salva l'intervento.
 */
export async function replaceServicePlans(
  tx: Db,
  serviceRecordId: string,
  vehicleId: string,
  planIds: readonly string[],
): Promise<void> {
  await tx.runAsync('DELETE FROM service_record_plans WHERE service_record_id = ?', [serviceRecordId]);
  const stamp = nowTimestamp();
  for (const planId of new Set(planIds)) {
    await tx.runAsync(
      `INSERT INTO service_record_plans (service_record_id, plan_id, created_at)
       SELECT ?, id, ? FROM maintenance_plans WHERE id = ? AND vehicle_id = ?`,
      [serviceRecordId, stamp, planId, vehicleId],
    );
  }
}
