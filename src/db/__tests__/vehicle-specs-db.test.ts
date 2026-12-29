/** Test: scheda tecnica nel database, nel backup e con «Annulla» (SPEC.md P124). */
import { exportData, LATEST_SCHEMA_VERSION, replaceAllData, type ScratchDb } from '@/backup/data';
import type { VehicleInput } from '@/domain/vehicle';
import type { VehicleSpecs } from '@/domain/vehicle-specs';
import { createTestDb } from '@/test-utils/node-db';
import { createOldVehicle } from '@/test-utils/old-vehicle';

import { prepareDatabase, runMigrations, type Db } from '../database';
import { MIGRATIONS } from '../migrations';
import { restoreSnapshot, takeSnapshot } from '../undo';
import { createVehicle, deleteVehicle, getVehicleSpecs, saveVehicleSpecs, setVehicleArchived, updateVehicle } from '../vehicles';

jest.mock('../ids', () => {
  let counter = 0;
  return { newId: () => `id-${++counter}` };
});

const CAR: VehicleInput = {
  name: 'Panda', make: 'Fiat', model: 'Panda', year: 2015, fuelType: 'benzina', timingDrive: 'catena',
  hasAdblue: false, plate: null, registrationDate: null, notes: null,
};
const SPECS: VehicleSpecs = { tyreSummer: '185/55 R15', oilType: "5W-40 «l'olio»", pressureFront: '2,2' };
const openScratch = async (): Promise<ScratchDb> => ({ db: createTestDb(), close: async () => undefined });

async function newDb(): Promise<Db> {
  const db = createTestDb();
  await prepareDatabase(db);
  return db;
}
const addCar = (db: Db) => createVehicle(db, CAR, { initialKm: 90_000, today: '2026-12-29', planKeys: null });
const rawSpecs = async (db: Db, id: string) =>
  (await db.getFirstAsync<{ specs: string | null }>('SELECT specs FROM vehicles WHERE id = ?', [id]))?.specs;

async function oldDb(): Promise<{ db: Db; id: string }> {
  const db = createTestDb();
  await db.execAsync('PRAGMA foreign_keys = ON;');
  await runMigrations(db, MIGRATIONS.filter((m) => m.version <= 17));
  return { db, id: await createOldVehicle(db, CAR, 90_000, '2026-12-01') };
}

test("dalla struttura 17: l'auto resta uguale, con la scheda vuota", async () => {
  const { db, id } = await oldDb();
  const before = await db.getFirstAsync<object>('SELECT * FROM vehicles WHERE id = ?', [id]);
  await runMigrations(db, MIGRATIONS);
  expect(await db.getFirstAsync('SELECT * FROM vehicles WHERE id = ?', [id])).toEqual({ ...before, specs: null });
  expect(await getVehicleSpecs(db, id)).toEqual({});
});

test('si salva, si rilegge e svuotandola torna a NULL; le altre auto non cambiano', async () => {
  const db = await newDb();
  const id = await addCar(db);
  const other = await addCar(db);
  await saveVehicleSpecs(db, id, SPECS);
  expect(await getVehicleSpecs(db, id)).toEqual(SPECS);
  expect(await rawSpecs(db, other)).toBeNull();
  await saveVehicleSpecs(db, id, {});
  expect(await rawSpecs(db, id)).toBeNull();
});

test("modificare o archiviare l'auto non tocca la scheda", async () => {
  const db = await newDb();
  const id = await addCar(db);
  await saveVehicleSpecs(db, id, SPECS);
  await updateVehicle(db, id, { ...CAR, name: 'Altro nome', fuelType: 'altro' });
  await setVehicleArchived(db, id, true);
  await setVehicleArchived(db, id, false);
  expect(await getVehicleSpecs(db, id)).toEqual(SPECS);
});

test("«Annulla» dopo aver eliminato l'auto rimette la scheda", async () => {
  const db = await newDb();
  const id = await addCar(db);
  await saveVehicleSpecs(db, id, SPECS);
  const snapshot = await takeSnapshot(db, 'auto', id);
  await deleteVehicle(db, id);
  await restoreSnapshot(db, snapshot);
  expect(await getVehicleSpecs(db, id)).toEqual(SPECS);
});

test('backup e ripristino di oggi tengono la scheda', async () => {
  const source = await newDb();
  const id = await addCar(source);
  await saveVehicleSpecs(source, id, SPECS);
  const target = await newDb();
  await replaceAllData(target, await exportData(source), { schemaVersion: LATEST_SCHEMA_VERSION }, openScratch);
  expect(await getVehicleSpecs(target, id)).toEqual(SPECS);
});

test('un backup della struttura 17 si ripristina, con la scheda vuota', async () => {
  const { db, id } = await oldDb();
  const target = await newDb();
  await replaceAllData(target, await exportData(db), { schemaVersion: 17 }, openScratch);
  expect(await rawSpecs(target, id)).toBeNull();
});
