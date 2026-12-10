/** Categorie dell'utente nel database (v1.1, SPEC.md §5.3 tabella custom_categories, P36). */
import { isCustomCategoryIcon } from '@/domain/categories';
import { yearCosts } from '@/domain/costs';
import { categoryInfo, categoryLabel, setCategoryData } from '@/domain/service';
import type { VehicleInput } from '@/domain/vehicle';
import { createTestDb } from '@/test-utils/node-db';

import {
  categoryUseCounts,
  countCategoryUse,
  createCustomCategory,
  deleteCustomCategory,
  getCustomCategory,
  listCustomCategories,
  loadCategoryData,
  setBuiltInCategoryHidden,
  setBuiltInCategoryLook,
  updateCustomCategory,
} from '../categories';
import { listCostEntries } from '../costs';
import { buildCsvFiles } from '../csv-export';
import { prepareDatabase } from '../database';
import { createPlan, getPlan } from '../plans';
import { getServiceRecord, saveServiceRecord } from '../services';
import { createVehicle } from '../vehicles';

jest.mock('../ids', () => {
  let counter = 0;
  return { newId: () => `id-${++counter}` };
});

const VEHICLE: VehicleInput = {
  name: 'Punto',
  make: 'Fiat',
  model: 'Punto',
  year: 2011,
  fuelType: 'benzina',
  timingDrive: null,
  hasAdblue: false,
  plate: null,
  registrationDate: null,
  notes: null,
};

async function setup() {
  const db = createTestDb();
  await prepareDatabase(db);
  const vehicleId = await createVehicle(db, VEHICLE, { initialKm: 100_000, today: '2026-01-10', planKeys: null });
  const service = (category: string, title: string, costCents: number | null) =>
    saveServiceRecord(db, {
      id: null,
      vehicleId,
      input: { date: '2026-06-01', km: 101_000, category: category as 'altro', title, workshop: null, costCents, notes: null },
      addPhotos: [],
      planIds: [],
      removeAttachmentIds: [],
    });
  const plan = (category: string) =>
    createPlan(db, vehicleId, {
      name: 'Lavaggio completo',
      category: category as 'altro',
      intervalKm: null,
      intervalMonths: 3,
      baselineDate: null,
      baselineKm: null,
      notes: null,
      serviceSlot: 'parte',
    });
  return { db, vehicleId, service, plan };
}

const reload = async (db: Awaited<ReturnType<typeof setup>>['db']) =>
  setCategoryData(await loadCategoryData(db), isCustomCategoryIcon);

afterEach(() => setCategoryData({ custom: [], builtIn: [] }, isCustomCategoryIcon));

describe('categorie dell\'utente', () => {
  test('si creano con un id "c_", si rinominano e compaiono con nome e icona', async () => {
    const { db } = await setup();
    const key = await createCustomCategory(db, { name: 'Lavaggio', icon: 'local_car_wash', color: null });
    expect(key.startsWith('c_')).toBe(true);
    await reload(db);
    expect(categoryLabel(key)).toBe('Lavaggio');

    await updateCustomCategory(db, key, { name: 'Lavaggi', icon: 'water_drop', color: null });
    expect(await getCustomCategory(db, key)).toMatchObject({ name: 'Lavaggi', icon: 'water_drop' });
    await reload(db);
    expect(categoryLabel(key)).toBe('Lavaggi');
  });

  test('il database rifiuta un id senza "c_" o un nome vuoto', async () => {
    const { db } = await setup();
    const now = '2026-12-08T10:00:00Z';
    await expect(
      db.runAsync('INSERT INTO custom_categories (id, name, icon, created_at, updated_at) VALUES (?, ?, ?, ?, ?)', [
        'tagliando',
        'Finta',
        'label',
        now,
        now,
      ]),
    ).rejects.toThrow();
    await expect(
      db.runAsync('INSERT INTO custom_categories (id, name, icon, created_at, updated_at) VALUES (?, ?, ?, ?, ?)', [
        'c_x',
        '',
        'label',
        now,
        now,
      ]),
    ).rejects.toThrow();
  });

  test('conta interventi e piani che la usano', async () => {
    const { db, service, plan } = await setup();
    const key = await createCustomCategory(db, { name: 'Lavaggio', icon: 'local_car_wash', color: null });
    await service(key, 'Lavaggio a mano', 1_500);
    await service(key, 'Lavaggio interni', 2_000);
    await plan(key);
    await service('tagliando', 'Tagliando', 20_000);
    expect(await countCategoryUse(db, key)).toEqual({ services: 2, plans: 1 });
    const counts = await categoryUseCounts(db);
    expect(counts.get(key)).toEqual({ services: 2, plans: 1 });
    expect(counts.get('tagliando')).toEqual({ services: 1, plans: 0 });
  });

  test('eliminandola, interventi e piani passano ad "Altro" e il resto non cambia', async () => {
    const { db, service, plan } = await setup();
    const key = await createCustomCategory(db, { name: 'Lavaggio', icon: 'local_car_wash', color: null });
    const keep = await createCustomCategory(db, { name: 'Parcheggio', icon: 'local_parking', color: null });
    const washed = (await service(key, 'Lavaggio a mano', 1_500)).id;
    const parked = (await service(keep, 'Garage', 5_000)).id;
    const planId = await plan(key);

    expect(await deleteCustomCategory(db, key)).toEqual({ services: 1, plans: 1 });
    expect(await getCustomCategory(db, key)).toBeNull();
    expect((await getServiceRecord(db, washed))?.category).toBe('altro');
    expect((await getServiceRecord(db, washed))?.title).toBe('Lavaggio a mano');
    expect((await getPlan(db, planId))?.category).toBe('altro');
    expect((await getServiceRecord(db, parked))?.category).toBe(keep);
    expect((await listCustomCategories(db)).map((c) => c.name)).toEqual(['Parcheggio']);
  });

  test('nei costi e nel CSV compaiono con il loro nome', async () => {
    const { db, vehicleId, service } = await setup();
    const key = await createCustomCategory(db, { name: 'Lavaggio', icon: 'local_car_wash', color: null });
    await reload(db);
    await service(key, 'Lavaggio a mano', 1_500);
    await service('tagliando', 'Tagliando', 20_000);

    const costs = yearCosts(await listCostEntries(db, vehicleId), 2026);
    expect(costs.categories.map((c) => c.category)).toEqual(['tagliando', key]);

    const files = await buildCsvFiles(db, '2026-12-08');
    const services = files.find((f) => f.text.includes('Lavaggio a mano'));
    expect(services?.text).toMatch(/;Lavaggio;Lavaggio a mano;/);
  });

  test('una categoria eliminata nel frattempo si mostra come "Altro"', async () => {
    const { db, vehicleId, service } = await setup();
    // Un intervento con una chiave che non esiste (per esempio da un backup di una versione futura).
    await service('c_sconosciuta', 'Qualcosa', 3_000);
    await reload(db);
    expect(categoryLabel('c_sconosciuta')).toBe('Altro');
    const costs = yearCosts(await listCostEntries(db, vehicleId), 2026);
    expect(costs.categories.map((c) => c.category)).toEqual(['altro']);
  });

  test('colore delle tue categorie: si salva e si cambia', async () => {
    const { db } = await setup();
    const key = await createCustomCategory(db, { name: 'Lavaggio', icon: 'local_car_wash', color: 'teal' });
    expect((await getCustomCategory(db, key))?.color).toBe('teal');
    await updateCustomCategory(db, key, { name: 'Lavaggio', icon: 'local_car_wash', color: 'pink' });
    await reload(db);
    expect(categoryInfo(key).accent).toBe('pink');
  });
});

describe("categorie già pronte cambiate dall'utente (P38)", () => {
  const rows = (db: Awaited<ReturnType<typeof setup>>['db']) =>
    db.getAllAsync<{ key: string; icon: string | null; color: string | null; hidden: number }>(
      'SELECT key, icon, color, hidden FROM builtin_categories ORDER BY key',
    );

  test("icona, colore e 'nascosta' si salvano; tornando com'era la riga sparisce", async () => {
    const { db } = await setup();
    await setBuiltInCategoryLook(db, 'freni', { icon: 'warning', color: 'teal' });
    await setBuiltInCategoryHidden(db, 'freni', true);
    expect(await rows(db)).toEqual([{ key: 'freni', icon: 'warning', color: 'teal', hidden: 1 }]);
    await reload(db);
    // Dalla v1.1 («Gruppi») "nascosta" resta nel database ma non nasconde più niente.
    expect(categoryInfo('freni')).toMatchObject({ label: 'Freni', icon: 'warning', accent: 'teal', hidden: false });

    // Cambiare l'aspetto non tocca "nascosta", e viceversa.
    await setBuiltInCategoryLook(db, 'freni', { icon: null, color: null });
    expect(await rows(db)).toEqual([{ key: 'freni', icon: null, color: null, hidden: 1 }]);
    await setBuiltInCategoryHidden(db, 'freni', false);
    expect(await rows(db)).toEqual([]);
  });

  test('"Altro" non si nasconde, né dal codice né nel database', async () => {
    const { db } = await setup();
    await expect(setBuiltInCategoryHidden(db, 'altro', true)).rejects.toThrow();
    await expect(
      db.runAsync("INSERT INTO builtin_categories (key, hidden, updated_at) VALUES ('altro', 1, 'x')"),
    ).rejects.toThrow();
    await setBuiltInCategoryLook(db, 'altro', { icon: 'star', color: 'olive' });
    expect(await rows(db)).toEqual([{ key: 'altro', icon: 'star', color: 'olive', hidden: 0 }]);
  });

  test('nascondere una categoria non tocca gli interventi e i piani che la usano', async () => {
    const { db, service, plan } = await setup();
    await service('impianto_gpl', 'Filtro GPL', 2_000);
    await plan('impianto_gpl');
    await setBuiltInCategoryHidden(db, 'impianto_gpl', true);
    expect(await countCategoryUse(db, 'impianto_gpl')).toEqual({ services: 1, plans: 1 });
  });
});
