/**
 * Piani di manutenzione nel database (SPEC.md §5.3, tabelle maintenance_plans e service_record_plans).
 *
 * - La base del piano è la più recente tra l'"ultima esecuzione" inserita a mano (baseline) e
 *   l'ultimo intervento collegato: qui si legge l'intervento, la scelta è in domain/schedule.ts.
 * - Eliminare un intervento toglie anche il collegamento (a cascata): il piano ricalcola la base.
 */
import { nowTimestamp, type IsoDate } from '@/domain/clock';
import type { MaintenancePlan, PlanInput } from '@/domain/plan';
import type { ServiceCategory } from '@/domain/service';
import { findTagliandoPlan, inferServiceSlot, noteForFuel, toServiceSlot, type ServiceSlot, type StandardPlan } from '@/domain/standard-plans';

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
  service_slot: string | null;
  icon: string | null;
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
    serviceSlot: toServiceSlot(row.service_slot),
    icon: row.icon ?? null,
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
  SELECT p.*, (SELECT v.fuel_type FROM vehicles v WHERE v.id = p.vehicle_id) AS vehicle_fuel, s.id AS ls_id, s.date AS ls_date, s.km AS ls_km, s.title AS ls_title
  FROM maintenance_plans p
  LEFT JOIN service_records s ON s.id = (
    SELECT s2.id FROM service_record_plans l JOIN service_records s2 ON s2.id = l.service_record_id
    WHERE l.plan_id = p.id
    ORDER BY s2.date DESC, s2.km DESC
    LIMIT 1
  )`;

type PlanWithLastRow = PlanRow & { vehicle_fuel: string | null; ls_id: string | null; ls_date: string | null; ls_km: number | null; ls_title: string | null };

function toPlanWithLast(row: PlanWithLastRow): PlanWithLastService {
  return {
    ...toPlan(row),
    notes: noteForFuel(row.notes, row.vehicle_fuel),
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
       active, template_item_key, service_slot, icon, notes, position, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
      input.serviceSlot,
      input.icon ?? null,
      input.notes,
      extra.position,
      stamp,
      stamp,
    ],
  );
  return id;
}

/**
 * I lavori "A ogni tagliando" seguono da soli l'intervallo del tagliando (v1.1, SPEC P50): prendono
 * i km e i mesi del tagliando dell'auto (il primo attivo per posizione, come domain/tagliando.ts,
 * groupTagliando). Senza un tagliando attivo non cambia niente. La migrazione 10 fa lo stesso per tutte le auto.
 * I km no a un lavoro con la data dell'ultima volta ma senza i km (e senza interventi collegati):
 * diventerebbe "da completare". Li prende quando ha i km di partenza (per esempio dal prossimo tagliando).
 */
export const SYNC_EVERY_TIME_SQL = `
  UPDATE maintenance_plans SET
    interval_km = CASE
      WHEN baseline_date IS NOT NULL AND baseline_km IS NULL
        AND id NOT IN (SELECT plan_id FROM service_record_plans) THEN interval_km
      ELSE (SELECT t.interval_km FROM maintenance_plans t
        WHERE t.vehicle_id = maintenance_plans.vehicle_id AND t.service_slot = 'tagliando' AND t.active = 1
        ORDER BY t.position, t.created_at LIMIT 1) END,
    interval_months = (SELECT t.interval_months FROM maintenance_plans t
      WHERE t.vehicle_id = maintenance_plans.vehicle_id AND t.service_slot = 'tagliando' AND t.active = 1
      ORDER BY t.position, t.created_at LIMIT 1)
  WHERE service_slot = 'ogni'
    AND EXISTS (SELECT 1 FROM maintenance_plans t
      WHERE t.vehicle_id = maintenance_plans.vehicle_id AND t.service_slot = 'tagliando' AND t.active = 1)`;

export async function syncEveryTimeIntervals(db: Db, vehicleId: string): Promise<void> {
  await db.runAsync(`${SYNC_EVERY_TIME_SQL} AND vehicle_id = ?`, [vehicleId]);
}

/** L'auto di un piano (per riallineare i lavori del tagliando dopo una modifica). */
async function vehicleOfPlan(db: Db, id: string): Promise<string | null> {
  return (await db.getFirstAsync<{ vehicle_id: string }>('SELECT vehicle_id FROM maintenance_plans WHERE id = ?', [id]))?.vehicle_id ?? null;
}

/** `templateItemKey`: la voce consigliata da cui viene (v1.1, «+ Manutenzione»), così non si propone più. */
export async function createPlan(db: Db, vehicleId: string, input: PlanInput, templateItemKey: string | null = null): Promise<string> {
  const id = await insertPlan(db, vehicleId, input, { position: await nextPosition(db, vehicleId), templateItemKey, active: true });
  await syncEveryTimeIntervals(db, vehicleId);
  return id;
}

/**
 * Nuova scadenza a km o a tempo creata insieme a un intervento («Ricordamelo di nuovo», 17/12/2026):
 * parte dall'intervento a cui viene collegata. Da chiamare dentro una transazione.
 */
export async function insertPlanInTransaction(tx: Db, vehicleId: string, input: PlanInput): Promise<string> {
  return insertPlan(tx, vehicleId, input, { position: await nextPosition(tx, vehicleId), templateItemKey: null, active: true });
}

/**
 * Piani proposti scelti, tutti "da completare" (senza ultima esecuzione). Da chiamare dentro una transazione.
 * Con `start` (auto nuova, v1.1, SPEC P47) partono invece da quella data a 0 km (i km solo ai piani a km).
 */
export async function insertStandardPlans(
  db: Db,
  vehicleId: string,
  plans: readonly StandardPlan[],
  start: IsoDate | null = null,
): Promise<void> {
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
        baselineDate: start,
        baselineKm: start !== null && plan.intervalKm !== null ? 0 : null,
        serviceSlot: plan.slot,
        notes: plan.note,
      },
      { position: position++, templateItemKey: plan.key, active: true },
    );
  }
  await syncEveryTimeIntervals(db, vehicleId);
}

/**
 * Dà "Al tagliando" ai piani che non l'hanno ancora (creati prima della v1.1 o arrivati da un
 * backup vecchio): il tagliando dell'auto diventa "È il tagliando", gli altri si deducono dal
 * loro intervallo (domain/standard-plans.ts, inferServiceSlot). Restituisce quanti piani ha toccato.
 */
export async function fillMissingServiceSlots(db: Db): Promise<number> {
  const missing = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM maintenance_plans WHERE service_slot IS NULL');
  if ((missing?.n ?? 0) === 0) return 0;
  const rows = await db.getAllAsync<PlanRow>('SELECT * FROM maintenance_plans ORDER BY vehicle_id, position, created_at');
  const byVehicle = new Map<string, PlanRow[]>();
  for (const row of rows) byVehicle.set(row.vehicle_id, [...(byVehicle.get(row.vehicle_id) ?? []), row]);
  let changed = 0;
  await db.transaction(async (tx) => {
    for (const plans of byVehicle.values()) {
      const view = plans.map((r) => ({
        id: r.id,
        serviceSlot: r.service_slot === null ? null : toServiceSlot(r.service_slot),
        templateItemKey: r.template_item_key,
        category: r.category,
        position: r.position,
      }));
      const tagliandoId = findTagliandoPlan(view)?.id ?? null;
      const tagliando = plans.find((r) => r.id === tagliandoId) ?? null;
      for (const row of plans) {
        if (row.service_slot !== null) continue;
        const slot: ServiceSlot =
          row.id === tagliandoId
            ? 'tagliando'
            : inferServiceSlot(
                { intervalKm: row.interval_km, intervalMonths: row.interval_months },
                tagliando ? { intervalKm: tagliando.interval_km, intervalMonths: tagliando.interval_months } : null,
              );
        await tx.runAsync('UPDATE maintenance_plans SET service_slot = ? WHERE id = ?', [slot, row.id]);
        changed++;
      }
    }
  });
  return changed;
}

export async function updatePlan(db: Db, id: string, input: PlanInput): Promise<void> {
  // L'icona cambia solo se il modulo la manda (icon assente = resta com'è).
  const withIcon = input.icon !== undefined;
  // Il modulo riceve la nota senza le frasi sul GPL (noteForFuel): se torna com'era, resta quella salvata.
  const saved = await db.getFirstAsync<{ notes: string | null; fuel: string | null }>(
    'SELECT p.notes, v.fuel_type AS fuel FROM maintenance_plans p JOIN vehicles v ON v.id = p.vehicle_id WHERE p.id = ?',
    [id],
  );
  const notes = saved && input.notes === noteForFuel(saved.notes, saved.fuel) ? saved.notes : input.notes;
  const result = await db.runAsync(
    `UPDATE maintenance_plans SET name = ?, category = ?, interval_km = ?, interval_months = ?, baseline_date = ?,
       baseline_km = ?, service_slot = ?, notes = ?, ${withIcon ? 'icon = ?, ' : ''}updated_at = ?
     WHERE id = ?`,
    [
      input.name,
      input.category,
      input.intervalKm,
      input.intervalMonths,
      input.baselineDate,
      input.baselineKm,
      input.serviceSlot,
      notes,
      ...(withIcon ? [input.icon ?? null] : []),
      nowTimestamp(),
      id,
    ],
  );
  if (result.changes === 0) throw new Error('Questo lavoro non esiste più.');
  const vehicleId = await vehicleOfPlan(db, id);
  if (vehicleId) await syncEveryTimeIntervals(db, vehicleId);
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

/**
 * Procedura guidata: il tagliando e i suoi piani "A ogni tagliando" prendono la stessa ultima
 * esecuzione, tutti insieme. Ai piani senza intervallo a km i km non si salvano.
 */
export async function setTagliandoBaseline(
  db: Db,
  tagliandoId: string,
  followers: readonly { id: string; intervalKm: number | null }[],
  baseline: { date: string; km: number | null },
): Promise<void> {
  await db.transaction(async (tx) => {
    await setPlanBaseline(tx, tagliandoId, baseline);
    for (const f of followers) await setPlanBaseline(tx, f.id, { date: baseline.date, km: f.intervalKm !== null ? baseline.km : null });
  });
}

/**
 * «Modifica il tagliando» (v1.1, SPEC P50), tutto insieme:
 * - intervallo e ultima volta del tagliando;
 * - `everyTimeIds`: i lavori spuntati "Si fa a ogni tagliando". Uno spuntato diventa "a ogni
 *   tagliando" (e prende l'intervallo del tagliando), uno tolto diventa "quando tocca";
 * - con l'ultima volta, i lavori "a ogni tagliando" ancora senza data prendono la stessa (i km solo
 *   a quelli a km), come nella procedura guidata.
 */
export async function saveTagliando(
  db: Db,
  vehicleId: string,
  tagliandoId: string,
  input: Pick<PlanInput, 'intervalKm' | 'intervalMonths' | 'baselineDate' | 'baselineKm'>,
  everyTimeIds: readonly string[],
): Promise<void> {
  await db.transaction(async (tx) => {
    const stamp = nowTimestamp();
    const result = await tx.runAsync(
      `UPDATE maintenance_plans SET interval_km = ?, interval_months = ?, baseline_date = ?, baseline_km = ?, updated_at = ?
       WHERE id = ? AND vehicle_id = ?`,
      [input.intervalKm, input.intervalMonths, input.baselineDate, input.baselineKm, stamp, tagliandoId, vehicleId],
    );
    if (result.changes === 0) throw new Error('Il tagliando non esiste più.');
    const others = await tx.getAllAsync<{ id: string; service_slot: string | null }>(
      "SELECT id, service_slot FROM maintenance_plans WHERE vehicle_id = ? AND active = 1 AND id <> ? AND (service_slot IS NULL OR service_slot <> 'tagliando')",
      [vehicleId, tagliandoId],
    );
    for (const p of others) {
      const ticked = everyTimeIds.includes(p.id);
      const slot = ticked ? 'ogni' : p.service_slot === 'ogni' ? 'alterno' : null;
      if (slot !== null && slot !== p.service_slot) {
        await tx.runAsync('UPDATE maintenance_plans SET service_slot = ?, updated_at = ? WHERE id = ?', [slot, stamp, p.id]);
      }
    }
    await syncEveryTimeIntervals(tx, vehicleId);
    if (input.baselineDate !== null) {
      await tx.runAsync(
        `UPDATE maintenance_plans SET baseline_date = ?, baseline_km = CASE WHEN interval_km IS NULL THEN NULL ELSE ? END, updated_at = ?
         WHERE vehicle_id = ? AND service_slot = 'ogni' AND active = 1 AND baseline_date IS NULL`,
        [input.baselineDate, input.baselineKm, stamp, vehicleId],
      );
    }
  });
}

/** Solo "Al tagliando" (pulsante "Metti nel tagliando" / "Togli dal tagliando" del dettaglio). */
export async function setPlanServiceSlot(db: Db, id: string, slot: ServiceSlot): Promise<void> {
  await db.runAsync('UPDATE maintenance_plans SET service_slot = ?, updated_at = ? WHERE id = ?', [slot, nowTimestamp(), id]);
  const vehicleId = await vehicleOfPlan(db, id);
  if (vehicleId) await syncEveryTimeIntervals(db, vehicleId);
}

export async function setPlanActive(db: Db, id: string, active: boolean): Promise<void> {
  await db.runAsync('UPDATE maintenance_plans SET active = ?, updated_at = ? WHERE id = ?', [active ? 1 : 0, nowTimestamp(), id]);
  const vehicleId = await vehicleOfPlan(db, id);
  if (vehicleId) await syncEveryTimeIntervals(db, vehicleId);
}

/**
 * Sposta il lavoro in un altro gruppo (v1.1, «Gruppi»). `icon`: l'icona scelta a mano, o null
 * per quella di partenza, che segue il gruppo nuovo (theme/accents.ts, planIcon). Gli interventi già registrati
 * restano nel loro gruppo.
 */
export async function movePlanToGroup(db: Db, id: string, category: ServiceCategory, icon: string | null): Promise<void> {
  const result = await db.runAsync('UPDATE maintenance_plans SET category = ?, icon = ?, updated_at = ? WHERE id = ?', [
    category,
    icon,
    nowTimestamp(),
    id,
  ]);
  if (result.changes === 0) throw new Error('Questo lavoro non esiste più.');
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
      // La nota com'è salvata: quella sul GPL serve se l'auto di arrivo ce l'ha.
      const saved = await tx.getFirstAsync<{ notes: string | null }>('SELECT notes FROM maintenance_plans WHERE id = ?', [plan.id]);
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
          serviceSlot: plan.serviceSlot,
          notes: saved?.notes ?? null,
          icon: plan.icon,
        },
        { position: position++, templateItemKey: plan.templateItemKey, active: true },
      );
      copied += 1;
    }
    await syncEveryTimeIntervals(tx, toVehicleId);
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
  // Un lavoro "a ogni tagliando" che ora ha un intervento collegato può prendere anche i km del tagliando.
  await syncEveryTimeIntervals(tx, vehicleId);
}
