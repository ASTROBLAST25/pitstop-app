/**
 * Km confermati dall'utente (v1.6, SPEC.md P86): con «Sì, sono giusti» il salto si conta e non è più
 * «Da controllare»; la conferma sta nel database e nei backup. Dati inventati.
 */
import { createOldVehicle } from '@/test-utils/old-vehicle';
import { createTestDb } from '@/test-utils/node-db';
import { exportData, LATEST_SCHEMA_VERSION, replaceAllData } from '@/backup/data';
import { kmDrivenInYear } from '@/domain/year-recap';
import { readingsToCheck } from '@/domain/odometer-history';
import type { FuelInput } from '@/domain/fuel';
import type { ServiceInput } from '@/domain/service';
import type { VehicleInput } from '@/domain/vehicle';

import { getSchemaVersion, prepareDatabase, runMigrations, type Db } from '../database';
import { createDeadline } from '../deadlines';
import { saveFuelEntry } from '../fuel';
import { MIGRATIONS } from '../migrations';
import { addManualReading, listReadings } from '../odometer';
import { markDoneWithService, saveServiceRecord } from '../services';
import { createVehicle } from '../vehicles';
import { loadYearRecapData } from '../year-recap';

jest.mock('../ids', () => {
  let counter = 0;
  return { newId: () => `id-${++counter}` };
});

const CAR: VehicleInput = {
  name: 'Finta',
  make: 'Marca',
  model: 'Modello',
  year: 2015,
  fuelType: 'benzina',
  timingDrive: null,
  hasAdblue: false,
  plate: null,
  registrationDate: null,
  notes: null,
};
const FUEL: FuelInput = {
  date: '2026-12-02', km: 104_100, fuel: 'benzina', litersCl: 3000, totalCents: 5000,
  isFull: true, missedPrevious: false, station: null, notes: null,
};
const SERVICE: ServiceInput = {
  date: '2026-12-02', km: 104_100, category: 'altro', title: 'Prova', workshop: null, costCents: null, notes: null,
};

async function setup(): Promise<{ db: Db; car: string }> {
  const db = createTestDb();
  await prepareDatabase(db);
  return { db, car: await createVehicle(db, CAR, { initialKm: 100_000, today: '2026-12-01', planKeys: null }) };
}
const flags = async (db: Db, car: string) => readingsToCheck(await listReadings(db, car)).size;
const service = (id: string | null, vehicleId: string, input: ServiceInput, kmConfirmed: boolean) => ({
  id, vehicleId, input, kmConfirmed, addPhotos: [], removeAttachmentIds: [], planIds: [],
});

describe('salto di km confermato', () => {
  it('Aggiorna km: confermato si conta, anche in «Il tuo anno»; non confermato no', async () => {
    const { db, car } = await setup();
    await addManualReading(db, car, { date: '2026-12-02', km: 104_100, confirmed: true });
    expect(await flags(db, car)).toBe(0);
    const { vehicles } = await loadYearRecapData(db, car);
    expect(kmDrivenInYear(vehicles[0].readings, 2026)).toBe(4_100);

    const other = await setup();
    await addManualReading(other.db, other.car, { date: '2026-12-02', km: 104_100 });
    expect(await flags(other.db, other.car)).toBe(1);
  });

  it('rifornimento: la conferma si salva; cambiando i km senza un salto si toglie', async () => {
    const { db, car } = await setup();
    const id = await saveFuelEntry(db, { id: null, vehicleId: car, input: FUEL, kmConfirmed: true });
    expect(await flags(db, car)).toBe(0);
    await saveFuelEntry(db, { id, vehicleId: car, input: { ...FUEL, km: 100_300 }, kmConfirmed: false });
    expect((await listReadings(db, car)).map((r) => [r.km, r.confirmed])).toEqual([[100_000, false], [100_300, false]]);
  });

  it('intervento, nuovo e modificato', async () => {
    const { db, car } = await setup();
    const { id } = await saveServiceRecord(db, service(null, car, SERVICE, false));
    expect(await flags(db, car)).toBe(1);
    // Correggere un vecchio salto: si riapre l'intervento e si conferma.
    await saveServiceRecord(db, service(id, car, SERVICE, true));
    expect(await flags(db, car)).toBe(0);
  });

  it('«Segna come fatta» della revisione', async () => {
    const { db, car } = await setup();
    const id = await createDeadline(db, car, {
      type: 'revisione', title: 'Revisione', dueDate: '2026-12-31', isEstimated: false, recurrenceMonths: 24, notes: null,
    });
    await markDoneWithService(
      db,
      { id, vehicleId: car, type: 'revisione' },
      { doneDate: '2026-12-02', km: 104_100, kmConfirmed: true, costCents: null, nextDueDate: '2028-12-31' },
    );
    expect(await flags(db, car)).toBe(0);
  });
});

it('migrazione 15: le letture di prima restano uguali e senza conferma', async () => {
  const db = createTestDb();
  await runMigrations(db, MIGRATIONS.filter((m) => m.version <= 14));
  const car = await createOldVehicle(db, CAR, 90_000, '2026-12-10');
  const before = await db.getAllAsync('SELECT * FROM odometer_readings');
  await runMigrations(db);
  expect(await getSchemaVersion(db)).toBe(LATEST_SCHEMA_VERSION);
  expect(await db.getAllAsync('SELECT * FROM odometer_readings')).toEqual(before.map((r) => ({ ...(r as object), confirmed: 0 })));
  expect(await listReadings(db, car)).toHaveLength(1);
});

it('la conferma torna con il backup, e un backup della 1.5 (struttura 14) si ripristina', async () => {
  const openScratch = async () => ({ db: createTestDb(), close: async () => undefined });
  const { db, car } = await setup();
  await addManualReading(db, car, { date: '2026-12-02', km: 104_100, confirmed: true });
  const target = (await setup()).db;
  await replaceAllData(target, await exportData(db), { schemaVersion: LATEST_SCHEMA_VERSION }, openScratch);
  expect(await flags(target, car)).toBe(0);

  const old = createTestDb();
  await runMigrations(old, MIGRATIONS.filter((m) => m.version <= 14));
  const oldCar = await createOldVehicle(old, CAR, 90_000, '2026-12-10');
  await replaceAllData(target, await exportData(old), { schemaVersion: 14 }, openScratch);
  expect((await listReadings(target, oldCar)).map((r) => [r.km, r.confirmed])).toEqual([[90_000, false]]);
});
