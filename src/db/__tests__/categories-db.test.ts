/** Categorie dell'utente nel database (v1.1, SPEC.md §5.3 tabella custom_categories, P36). */
import { isCustomCategoryIcon } from '@/domain/categories';
import { yearCosts } from '@/domain/costs';
import { categoryLabel, setCustomCategories } from '@/domain/service';
import type { VehicleInput } from '@/domain/vehicle';
import { createTestDb } from '@/test-utils/node-db';

import {
  categoryUseCounts,
  countCategoryUse,
  createCustomCategory,
  deleteCustomCategory,
  getCustomCategory,
  listCustomCategories,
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
  plate: null,
  registrationDate: null,
  notes: null,
};

async function setup() {
  const db = createTestDb();
  await prepareDatabase(db);
  const vehicleId = await createVehicle(db, VEHICLE, { initialKm: 100_000, today: '2026-01-10', templateKey: null });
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
    });
  return { db, vehicleId, service, plan };
}

const reload = async (db: Awaited<ReturnType<typeof setup>>['db']) =>
  setCustomCategories(await listCustomCategories(db), isCustomCategoryIcon);

afterEach(() => setCustomCategories([], isCustomCategoryIcon));

describe('categorie dell\'utente', () => {
  test('si creano con un id "c_", si rinominano e compaiono con nome e icona', async () => {
    const { db } = await setup();
    const key = await createCustomCategory(db, { name: 'Lavaggio', icon: 'local_car_wash' });
    expect(key.startsWith('c_')).toBe(true);
    await reload(db);
    expect(categoryLabel(key)).toBe('Lavaggio');

    await updateCustomCategory(db, key, { name: 'Lavaggi', icon: 'water_drop' });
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
    const key = await createCustomCategory(db, { name: 'Lavaggio', icon: 'local_car_wash' });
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
    const key = await createCustomCategory(db, { name: 'Lavaggio', icon: 'local_car_wash' });
    const keep = await createCustomCategory(db, { name: 'Parcheggio', icon: 'local_parking' });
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
    const key = await createCustomCategory(db, { name: 'Lavaggio', icon: 'local_car_wash' });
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
});
