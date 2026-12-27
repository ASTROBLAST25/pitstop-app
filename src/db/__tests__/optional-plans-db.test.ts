/**
 * Test: manutenzioni di base e facoltative (v1.1, SPEC P48, PROGETTO-SCADENZE-09-12-2026).
 * - Con un'auto si creano solo quelle di base.
 * - La migrazione 9 toglie le facoltative mai compilate e lascia tutto il resto.
 */
import { basePlans, missingStandardPlans, OPTIONAL_PLAN_KEYS, proposePlans, suggestedPlans } from '@/domain/standard-plans';
import type { VehicleInput } from '@/domain/vehicle';
import { createTestDb } from '@/test-utils/node-db';
import { createOldVehicle } from '@/test-utils/old-vehicle';

import { prepareDatabase, runMigrations, type Db } from '../database';
import { MIGRATIONS } from '../migrations';
import { loadVehicleDues } from '../dues';
import { createPlan, listPlans } from '../plans';
import { createVehicle } from '../vehicles';

jest.mock('../ids', () => {
  let counter = 0;
  return { newId: () => `id-${++counter}` };
});

const CAR: VehicleInput = {
  name: 'Punto',
  make: 'Fiat',
  model: 'Punto',
  year: 2014,
  fuelType: 'benzina_gpl',
  timingDrive: 'cinghia',
  hasAdblue: false,
  plate: null,
  registrationDate: '2014-03-10',
  notes: null,
};

describe('manutenzioni di base', () => {
  it('benzina + GPL con cinghia: tagliando, lavori a ogni tagliando e cinghia; niente facoltative', () => {
    expect(basePlans('benzina_gpl', { timingDrive: 'cinghia', hasAdblue: false }).map((p) => p.key)).toEqual([
      'tagliando',
      'olio',
      'filtro-abitacolo',
      'filtro-aria',
      'controllo-freni',
      'filtro-gpl',
      'distribuzione',
    ]);
  });

  it('diesel con catena e AdBlue: niente cinghia, sì FAP e AdBlue', () => {
    const keys = basePlans('diesel', { timingDrive: 'catena', hasAdblue: true }).map((p) => p.key);
    expect(keys).toEqual(['tagliando', 'olio', 'filtro-abitacolo', 'filtro-aria', 'controllo-freni', 'fap', 'adblue']);
  });

  it('ogni piano proposto è di base o facoltativo', () => {
    const all = proposePlans('benzina_gpl', { timingDrive: null, hasAdblue: false }).map((p) => p.key);
    const base = basePlans('benzina_gpl', { timingDrive: null, hasAdblue: false }).map((p) => p.key);
    expect(all.filter((k) => !base.includes(k)).every((k) => OPTIONAL_PLAN_KEYS.includes(k))).toBe(true);
  });

  it('la migrazione 9 ha le stesse voci facoltative del codice', () => {
    const sql = MIGRATIONS.find((m) => m.version === 9)!.sql;
    const inSql = [...sql.matchAll(/'([a-z-]+)'/g)].map((m) => m[1]).filter((k) => !['tagliando', 'ogni'].includes(k));
    expect([...inSql].sort()).toEqual([...OPTIONAL_PLAN_KEYS].sort());
  });

  it('creando un’auto si creano solo le manutenzioni di base', async () => {
    const db = createTestDb();
    await prepareDatabase(db);
    const keys = basePlans('benzina_gpl', CAR).map((p) => p.key);
    const id = await createVehicle(db, CAR, { initialKm: 120_000, today: '2026-12-09', planKeys: keys });
    expect((await listPlans(db, id)).map((p) => p.templateItemKey)).toEqual(keys);
  });
});

describe('«+ Manutenzione»: consigliate', () => {
  it('una consigliata aggiunta non si propone più; le altre sì', async () => {
    const db = createTestDb();
    await prepareDatabase(db);
    const id = await createVehicle(db, CAR, { initialKm: 120_000, today: '2026-12-09', planKeys: basePlans('benzina_gpl', CAR).map((p) => p.key) });
    const before = missingStandardPlans('benzina_gpl', CAR, (await listPlans(db, id)).map((p) => p.templateItemKey)).map((p) => p.key);
    expect(before).toEqual(['pastiglie', 'dischi', 'liquido-freni', 'candele', 'gpl-fase-liquida', 'valvole', 'liquido-refrigerante']);
    await createPlan(
      db,
      id,
      {
        name: 'Pastiglie freni',
        category: 'freni',
        intervalKm: 30000,
        intervalMonths: null,
        baselineDate: '2026-12-09',
        baselineKm: 120_000,
        serviceSlot: 'alterno',
        notes: null,
      },
      'pastiglie',
    );
    const after = missingStandardPlans('benzina_gpl', CAR, (await listPlans(db, id)).map((p) => p.templateItemKey)).map((p) => p.key);
    expect(after).toEqual(before.filter((k) => k !== 'pastiglie'));
  });
});

describe('consigliate e tagliando fatto a mano', () => {
  it('con un tagliando senza voce non si propone il tagliando; senza tagliando sì', () => {
    const parts = { timingDrive: 'catena' as const, hasAdblue: false };
    const mine = [{ templateItemKey: null, serviceSlot: 'tagliando' as const }];
    expect(suggestedPlans('benzina', parts, mine).map((p) => p.key)).not.toContain('tagliando');
    expect(suggestedPlans('benzina', parts, []).map((p) => p.key)).toContain('tagliando');
  });
});

describe('voci senza data (P49)', () => {
  it('il tagliando senza data conta una volta, con i lavori che si fanno ogni volta; la cinghia a parte', async () => {
    const db = createTestDb();
    await prepareDatabase(db);
    const id = await createVehicle(db, CAR, { initialKm: 120_000, today: '2026-12-09', planKeys: basePlans('benzina_gpl', CAR).map((p) => p.key) });
    const dues = await loadVehicleDues(db, id, '2026-12-09');
    expect(dues.plans.filter((p) => p.status === 'da_completare')).toHaveLength(7);
    expect(dues.undated.plans).toBe(2);
    // I nomi, nell'ordine delle domande di «Completa» (P102).
    expect(dues.undated.names).toHaveLength(dues.incompleteCount);
    expect(dues.undated.names[0]).toBe('Tagliando');
    expect(dues.incompleteCount).toBe(2 + dues.undated.deadlines);
  });
});

describe('migrazione 9: via le facoltative mai compilate', () => {
  async function v8WithPlans(): Promise<{ db: Db; vehicleId: string }> {
    const db = createTestDb();
    await runMigrations(
      db,
      MIGRATIONS.filter((m) => m.version <= 8),
    );
    const vehicleId = await createOldVehicle(db, CAR, 120_000, '2026-12-09');
    const plan = async (id: string, key: string | null, slot: string | null, baseline: string | null) =>
      db.runAsync(
        `INSERT INTO maintenance_plans (id, vehicle_id, name, category, interval_km, interval_months, baseline_date,
           baseline_km, active, template_item_key, notes, position, created_at, updated_at, service_slot)
         VALUES (?, ?, ?, 'altro', 30000, NULL, ?, ?, 1, ?, NULL, 0, 'x', 'x', ?)`,
        [id, vehicleId, id, baseline, baseline ? 100_000 : null, key, slot],
      );
    await plan('tagliando', 'tagliando', 'tagliando', null);
    await plan('olio', 'olio', 'ogni', null);
    await plan('cinghia', 'distribuzione', 'parte', null);
    await plan('pastiglie-vuote', 'pastiglie', 'alterno', null);
    await plan('candele-vuote', 'candele', null, null);
    await plan('punterie-vuote', 'punterie', 'alterno', null);
    await plan('refrigerante-vuoto', 'liquido-refrigerante', 'parte', null);
    await plan('dischi-con-data', 'dischi', 'alterno', '2025-01-10');
    await plan('liquido-con-intervento', 'liquido-freni', 'alterno', null);
    await plan('valvole-nel-tagliando', 'valvole', 'ogni', null);
    await plan('mio', null, 'parte', null);
    await db.runAsync(
      `INSERT INTO service_records (id, vehicle_id, date, km, category, title, workshop, cost_cents, notes, created_at, updated_at)
       VALUES ('s1', ?, '2025-06-01', 110000, 'freni', 'Freni', NULL, NULL, NULL, 'x', 'x')`,
      [vehicleId],
    );
    await db.runAsync("INSERT INTO service_record_plans (service_record_id, plan_id, created_at) VALUES ('s1', 'liquido-con-intervento', 'x')");
    return { db, vehicleId };
  }

  it('toglie solo le facoltative senza data e senza interventi', async () => {
    const { db, vehicleId } = await v8WithPlans();
    await runMigrations(db);
    const left = (await db.getAllAsync<{ id: string }>('SELECT id FROM maintenance_plans WHERE vehicle_id = ? ORDER BY id', [vehicleId])).map(
      (r) => r.id,
    );
    expect(left).toEqual([
      'cinghia',
      'dischi-con-data',
      'liquido-con-intervento',
      'mio',
      'olio',
      'tagliando',
      'valvole-nel-tagliando',
    ]);
    // L'intervento collegato resta collegato.
    expect(await db.getAllAsync('SELECT plan_id FROM service_record_plans')).toEqual([{ plan_id: 'liquido-con-intervento' }]);
  });
});
