/**
 * Test: «Modifica il tagliando» e i lavori che seguono il tagliando (v1.1, SPEC P50).
 * - saveTagliando: intervallo, ultima volta, caselle "a ogni tagliando".
 * - Migrazione 10: allinea una volta i lavori "a ogni tagliando" all'intervallo del tagliando.
 */
import type { PlanInput } from '@/domain/plan';
import type { ServiceSlot } from '@/domain/standard-plans';
import type { VehicleInput } from '@/domain/vehicle';
import { createTestDb } from '@/test-utils/node-db';
import { createOldVehicle } from '@/test-utils/old-vehicle';

import { prepareDatabase, runMigrations, type Db } from '../database';
import { loadVehicleDues } from '../dues';
import { MIGRATIONS } from '../migrations';
import { createPlan, listPlans, saveTagliando, SYNC_EVERY_TIME_SQL } from '../plans';
import { createVehicle } from '../vehicles';

jest.mock('../ids', () => {
  let counter = 0;
  return { newId: () => `id-${++counter}` };
});

const TODAY = '2026-12-09';

const CAR: VehicleInput = {
  name: 'Punto',
  make: 'Fiat',
  model: 'Grande Punto',
  year: 2011,
  fuelType: 'benzina_gpl',
  timingDrive: null,
  hasAdblue: false,
  plate: null,
  registrationDate: '2011-03-15',
  notes: null,
};

const plan = (
  name: string,
  slot: ServiceSlot,
  km: number | null,
  months: number | null,
  base: string | null = null,
  baseKm: number | null = null,
): PlanInput => ({
  name,
  category: 'olio_filtri',
  intervalKm: km,
  intervalMonths: months,
  baselineDate: base,
  baselineKm: baseKm,
  serviceSlot: slot,
  notes: null,
});

async function setup() {
  const db = createTestDb();
  await prepareDatabase(db);
  const id = await createVehicle(db, CAR, { initialKm: 190_000, today: TODAY, planKeys: null });
  const t = await createPlan(db, id, plan('Tagliando', 'tagliando', 15000, 12));
  const olio = await createPlan(db, id, plan('Olio', 'ogni', 15000, 12));
  const aria = await createPlan(db, id, plan('Filtro aria', 'ogni', 15000, 12, '2026-06-01', 186_000));
  const candele = await createPlan(db, id, plan('Candele', 'alterno', 30000, 24, '2025-01-10', 170_000));
  const cinghia = await createPlan(db, id, plan('Cinghia', 'parte', 120000, 72, '2022-01-10', 140_000));
  const get = async (pid: string) => (await listPlans(db, id)).find((p) => p.id === pid)!;
  return { db, id, t, olio, aria, candele, cinghia, get };
}

describe('saveTagliando', () => {
  it('nuovo intervallo: i lavori a ogni tagliando lo seguono; gli altri no', async () => {
    const { db, id, t, olio, aria, candele, cinghia, get } = await setup();
    await saveTagliando(db, id, t, { intervalKm: 20000, intervalMonths: 24, baselineDate: null, baselineKm: null }, [olio, aria]);
    expect(await get(t)).toMatchObject({ intervalKm: 20000, intervalMonths: 24 });
    expect(await get(olio)).toMatchObject({ serviceSlot: 'ogni', intervalKm: 20000, intervalMonths: 24 });
    expect(await get(candele)).toMatchObject({ serviceSlot: 'alterno', intervalKm: 30000, intervalMonths: 24 });
    expect(await get(cinghia)).toMatchObject({ serviceSlot: 'parte', intervalKm: 120000 });
  });

  it('spunta e togli la spunta: spuntato diventa "a ogni tagliando", tolto diventa "quando tocca"', async () => {
    const { db, id, t, olio, aria, candele, cinghia, get } = await setup();
    await saveTagliando(db, id, t, { intervalKm: 15000, intervalMonths: 12, baselineDate: null, baselineKm: null }, [olio, candele]);
    expect(await get(candele)).toMatchObject({ serviceSlot: 'ogni', intervalKm: 15000, intervalMonths: 12 });
    expect(await get(aria)).toMatchObject({ serviceSlot: 'alterno', intervalKm: 15000, intervalMonths: 12 });
    expect((await get(cinghia)).serviceSlot).toBe('parte');
  });

  it('ultima volta: la prendono i lavori a ogni tagliando senza data; chi ha una data la tiene', async () => {
    const { db, id, t, olio, aria, get } = await setup();
    await saveTagliando(db, id, t, { intervalKm: 15000, intervalMonths: 12, baselineDate: '2026-05-01', baselineKm: 185_000 }, [olio, aria]);
    expect(await get(t)).toMatchObject({ baselineDate: '2026-05-01', baselineKm: 185_000 });
    expect(await get(olio)).toMatchObject({ baselineDate: '2026-05-01', baselineKm: 185_000 });
    expect(await get(aria)).toMatchObject({ baselineDate: '2026-06-01', baselineKm: 186_000 });
  });

  it('tagliando senza data: è "da completare" e non "OK" anche se un suo lavoro ha la data', async () => {
    const { db, id } = await setup();
    const dues = await loadVehicleDues(db, id, TODAY);
    expect(dues.grouped.find((d) => d.kind === 'tagliando')?.status).toBe('da_completare');
  });

  it('un tagliando che non c’è più: errore e nessuna modifica', async () => {
    const { db, id, olio, get } = await setup();
    await expect(
      saveTagliando(db, id, 'non-esiste', { intervalKm: 1000, intervalMonths: null, baselineDate: null, baselineKm: null }, []),
    ).rejects.toThrow('Il tagliando non esiste più.');
    expect((await get(olio)).serviceSlot).toBe('ogni');
  });
});

describe('migrazione 10: lavori a ogni tagliando allineati', () => {
  it('ha la stessa regola di SYNC_EVERY_TIME_SQL', () => {
    const norm = (sql: string) => sql.replace(/\s+/g, ' ').replace(/;\s*$/, '').trim();
    expect(norm(MIGRATIONS.find((m) => m.version === 10)!.sql)).toBe(norm(SYNC_EVERY_TIME_SQL));
  });

  it('allinea gli intervalli, non le date; le auto senza tagliando attivo restano come sono', async () => {
    const db: Db = createTestDb();
    await runMigrations(
      db,
      MIGRATIONS.filter((m) => m.version <= 9),
    );
    const a = await createOldVehicle(db, CAR, 190_000, TODAY);
    const b = await createOldVehicle(db, { ...CAR, name: 'Altra' }, 50_000, TODAY);
    const insert = async (pid: string, vid: string, slot: string, km: number | null, months: number | null, active = 1, position = 0) =>
      db.runAsync(
        `INSERT INTO maintenance_plans (id, vehicle_id, name, category, interval_km, interval_months, baseline_date,
           baseline_km, active, template_item_key, notes, position, created_at, updated_at, service_slot)
         VALUES (?, ?, ?, 'olio_filtri', ?, ?, '2025-05-01', 100000, ?, NULL, NULL, ?, 'x', 'x', ?)`,
        [pid, vid, pid, km, months, active, position, slot],
      );
    await insert('t', a, 'tagliando', 15000, 12);
    await insert('aria', a, 'ogni', 30000, 24, 1, 1);
    await insert('candele', a, 'alterno', 30000, 24, 1, 2);
    await insert('t-spento', b, 'tagliando', 10000, 12, 0);
    await insert('olio-b', b, 'ogni', 20000, 24, 1, 1);
    // A ogni tagliando, solo a mesi, con la data ma senza km: prende i mesi, non i km (resterebbe da completare).
    await db.runAsync(
      `INSERT INTO maintenance_plans (id, vehicle_id, name, category, interval_km, interval_months, baseline_date,
         baseline_km, active, template_item_key, notes, position, created_at, updated_at, service_slot)
       VALUES ('mesi', ?, 'mesi', 'olio_filtri', NULL, 24, '2025-05-01', NULL, 1, NULL, NULL, 3, 'x', 'x', 'ogni')`,
      [a],
    );
    await runMigrations(db);
    const row = async (pid: string) =>
      db.getFirstAsync<{ interval_km: number; interval_months: number; baseline_date: string }>(
        'SELECT interval_km, interval_months, baseline_date FROM maintenance_plans WHERE id = ?',
        [pid],
      );
    expect(await row('aria')).toEqual({ interval_km: 15000, interval_months: 12, baseline_date: '2025-05-01' });
    expect(await row('candele')).toMatchObject({ interval_km: 30000, interval_months: 24 });
    expect(await row('olio-b')).toMatchObject({ interval_km: 20000, interval_months: 24 });
    expect(await row('mesi')).toMatchObject({ interval_km: null, interval_months: 12 });
  });
});
