/**
 * Test: «Gruppi» (v1.1, PROGETTO-LAVORI-10-12-2026).
 * - La migrazione 11 dà a ogni lavoro la sua icona: copia nei lavori l'icona che l'utente aveva
 *   scelto per il loro gruppo (così a vista non cambia niente), il resto resta NULL.
 * - L'icona si salva con il lavoro, si copia con «Copia manutenzioni», non cambia se il modulo non
 *   la manda; «Sposta» cambia solo il gruppo del lavoro, non quello degli interventi.
 */
import { isCustomCategoryIcon } from '@/domain/categories';
import type { PlanInput } from '@/domain/plan';
import { setCategoryData } from '@/domain/service';
import type { VehicleInput } from '@/domain/vehicle';
import { planIcon } from '@/theme/accents';
import { createTestDb } from '@/test-utils/node-db';
import { createOldVehicle } from '@/test-utils/old-vehicle';

import { loadCategoryData } from '../categories';
import { prepareDatabase, runMigrations, type Db } from '../database';
import { MIGRATIONS } from '../migrations';
import { copyPlans, createPlan, getPlan, movePlanToGroup, updatePlan } from '../plans';
import { saveServiceRecord } from '../services';
import { createVehicle } from '../vehicles';

jest.mock('../ids', () => {
  let counter = 0;
  return { newId: () => `id-${++counter}` };
});

const CAR: VehicleInput = {
  name: 'Panda',
  make: 'Fiat',
  model: 'Panda',
  year: 2015,
  fuelType: 'benzina',
  timingDrive: 'catena',
  hasAdblue: false,
  plate: null,
  registrationDate: null,
  notes: null,
};

const PLAN: PlanInput = {
  name: 'Lavaggio',
  category: 'altro',
  intervalKm: null,
  intervalMonths: 3,
  baselineDate: null,
  baselineKm: null,
  serviceSlot: 'parte',
  notes: null,
};

describe('migrazione 11: ogni lavoro ha la sua icona', () => {
  async function v10WithPlans(): Promise<Db> {
    const db = createTestDb();
    await runMigrations(
      db,
      MIGRATIONS.filter((m) => m.version <= 10),
    );
    const vehicleId = await createOldVehicle(db, CAR, 90_000, '2026-12-10');
    await db.runAsync(
      "INSERT INTO custom_categories (id, name, icon, color, created_at, updated_at) VALUES ('c_pulizia', 'Pulizia', 'local_car_wash', 'sky', 'x', 'x')",
    );
    await db.runAsync("INSERT INTO builtin_categories (key, icon, color, hidden, updated_at) VALUES ('freni', 'warning', 'teal', 0, 'x')");
    // Solo il colore cambiato: l'icona resta quella di partenza.
    await db.runAsync("INSERT INTO builtin_categories (key, icon, color, hidden, updated_at) VALUES ('gomme', NULL, 'olive', 1, 'x')");
    const plan = async (id: string, category: string, key: string | null) =>
      db.runAsync(
        `INSERT INTO maintenance_plans (id, vehicle_id, name, category, interval_km, interval_months, baseline_date,
           baseline_km, active, template_item_key, notes, position, created_at, updated_at, service_slot)
         VALUES (?, ?, ?, ?, 30000, NULL, NULL, NULL, 1, ?, NULL, 0, 'x', 'x', 'parte')`,
        [id, vehicleId, id, category, key],
      );
    await plan('lavaggio', 'c_pulizia', null);
    await plan('pastiglie', 'freni', 'pastiglie');
    await plan('freni-mio', 'freni', null);
    await plan('gomme', 'gomme', null);
    await plan('olio', 'olio_filtri', 'olio');
    return db;
  }

  it("copia nei lavori l'icona scelta per il gruppo; gli altri restano senza", async () => {
    const db = await v10WithPlans();
    expect(await runMigrations(db)).toEqual({ from: 10, to: MIGRATIONS[MIGRATIONS.length - 1].version });
    const rows = await db.getAllAsync<{ id: string; icon: string | null }>('SELECT id, icon FROM maintenance_plans ORDER BY id');
    expect(rows).toEqual([
      { id: 'freni-mio', icon: 'warning' },
      { id: 'gomme', icon: null },
      { id: 'lavaggio', icon: 'local_car_wash' },
      { id: 'olio', icon: null },
      { id: 'pastiglie', icon: 'warning' },
    ]);
  });

  it('a vista non cambia niente: ogni lavoro ha la stessa icona di prima', async () => {
    const db = await v10WithPlans();
    await runMigrations(db);
    setCategoryData(await loadCategoryData(db), isCustomCategoryIcon);
    const icons = await db.getAllAsync<{ id: string; category: string; template_item_key: string | null; icon: string | null }>(
      'SELECT id, category, template_item_key, icon FROM maintenance_plans ORDER BY id',
    );
    const shown = Object.fromEntries(icons.map((r) => [r.id, planIcon({ category: r.category, templateItemKey: r.template_item_key, icon: r.icon })]));
    // Prima della v1.1 l'icona scelta per il gruppo valeva per tutti i suoi lavori (l'olio ha il disegno nuovo del 28/12/2026).
    expect(shown).toEqual({ 'freni-mio': 'warning', gomme: 'tire_repair', lavaggio: 'local_car_wash', olio: 'oil_can', pastiglie: 'warning' });
  });
});

describe('icona e gruppo del lavoro', () => {
  async function setup() {
    const db = createTestDb();
    await prepareDatabase(db);
    setCategoryData(await loadCategoryData(db), isCustomCategoryIcon);
    const vehicleId = await createVehicle(db, CAR, { initialKm: 90_000, today: '2026-12-01', planKeys: [] });
    const other = await createVehicle(db, { ...CAR, name: 'Seconda' }, { initialKm: 10_000, today: '2026-12-01', planKeys: [] });
    return { db, vehicleId, other };
  }

  it("si salva con il lavoro, si copia, e non cambia se il modulo non la manda", async () => {
    const { db, vehicleId, other } = await setup();
    const id = await createPlan(db, vehicleId, { ...PLAN, icon: 'local_car_wash' });
    expect((await getPlan(db, id))?.icon).toBe('local_car_wash');

    await updatePlan(db, id, { ...PLAN, name: 'Lavaggio completo' });
    expect(await getPlan(db, id)).toMatchObject({ name: 'Lavaggio completo', icon: 'local_car_wash' });

    await updatePlan(db, id, { ...PLAN, icon: null });
    expect((await getPlan(db, id))?.icon).toBeNull();

    await updatePlan(db, id, { ...PLAN, icon: 'soap' });
    expect(await copyPlans(db, vehicleId, other, [id])).toBe(1);
    const copied = await db.getFirstAsync<{ icon: string | null }>('SELECT icon FROM maintenance_plans WHERE vehicle_id = ?', [other]);
    expect(copied?.icon).toBe('soap');
  });

  it('«Sposta» cambia il gruppo del lavoro, e l’icona di partenza lo segue; gli interventi restano dove sono', async () => {
    const { db, vehicleId } = await setup();
    const id = await createPlan(db, vehicleId, { ...PLAN, name: 'Batteria', category: 'batteria', intervalMonths: 48 });
    const { id: serviceId } = await saveServiceRecord(db, {
      id: null,
      vehicleId,
      input: { date: '2026-12-01', km: 90_000, category: 'batteria', title: 'Batteria nuova', workshop: null, costCents: 9_000, notes: null },
      addPhotos: [],
      removeAttachmentIds: [],
      planIds: [id],
    });
    const before = (await getPlan(db, id))!;
    expect(planIcon(before)).toBe('car_battery');

    // Icona mai scelta: segue il gruppo nuovo.
    await movePlanToGroup(db, id, 'altro', before.icon ?? null);
    const after = (await getPlan(db, id))!;
    expect(after).toMatchObject({ category: 'altro', icon: null });
    expect(planIcon(after)).toBe(planIcon({ category: 'altro', templateItemKey: null }));
    const service = await db.getFirstAsync<{ category: string }>('SELECT category FROM service_records WHERE id = ?', [serviceId]);
    expect(service?.category).toBe('batteria');

    await expect(movePlanToGroup(db, 'non-esiste', 'altro', null)).rejects.toThrow('non esiste più');
  });
});
