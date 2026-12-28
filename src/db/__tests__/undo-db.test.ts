/**
 * «Annulla» dopo un'eliminazione (P110): le righe tornano uguali, comprese quelle tolte a cascata.
 */
import type { VehicleInput } from '@/domain/vehicle';
import { createTestDb } from '@/test-utils/node-db';

import { prepareDatabase, type Db } from '../database';
import { createDeadline, deleteDeadline, getDeadline, markDeadlineDone } from '../deadlines';
import { deleteFuelEntry } from '../fuel';
import { addManualReading, deleteManualReading } from '../odometer';
import { deletePlan, listPlans } from '../plans';
import { deleteServiceRecord, saveServiceRecord } from '../services';
import { mergeSnapshots, restoreSnapshot, takeSnapshot, unusedFiles, type DeletedKind } from '../undo';
import { createVehicle, deleteVehicle, setVehicleArchived, setVehiclePhoto } from '../vehicles';

jest.mock('../ids', () => {
  let counter = 0;
  return { newId: () => `id-${++counter}` };
});

const VEHICLE: VehicleInput = {
  name: 'Prova',
  make: 'Fiat',
  model: 'Panda',
  year: 2020,
  fuelType: 'benzina',
  timingDrive: null,
  hasAdblue: false,
  plate: null,
  registrationDate: null,
  notes: null,
};

const TABLES = [
  'vehicles',
  'service_records',
  'attachments',
  'service_documents',
  'service_record_plans',
  'maintenance_plans',
  'fuel_entries',
  'odometer_readings',
  'admin_deadlines',
];

async function dump(db: Db) {
  const all: Record<string, unknown[]> = {};
  for (const table of TABLES) {
    all[table] = (await db.getAllAsync<object>(`SELECT * FROM ${table}`)).map((r) => JSON.stringify(r)).sort();
  }
  return all;
}

async function setup() {
  const db = createTestDb();
  await prepareDatabase(db);
  const vehicleId = await createVehicle(db, VEHICLE, { initialKm: 10000, today: '2026-01-01', planKeys: null });
  await db.runAsync(
    `INSERT INTO maintenance_plans (id, vehicle_id, name, category, interval_months, created_at, updated_at)
     VALUES ('piano', ?, 'Olio', 'tagliando', 12, 'x', 'x')`,
    [vehicleId],
  );
  const service = await saveServiceRecord(db, {
    id: null,
    vehicleId,
    input: { date: '2026-02-01', km: 11000, category: 'tagliando', title: 'Tagliando', workshop: null, costCents: 100, notes: null },
    planIds: ['piano'],
    removeAttachmentIds: [],
    addPhotos: [{ fileName: 'foto-1.jpg', width: 10, height: 10, sizeBytes: 10 }],
    addDocuments: [{ fileName: 'doc-1.pdf', displayName: 'Fattura.pdf', mimeType: 'application/pdf', sizeBytes: 10 }],
  });
  return { db, vehicleId, serviceId: service.id };
}

/** Elimina e annulla: il database deve tornare identico. */
async function roundTrip(db: Db, kind: DeletedKind, id: string, remove: () => Promise<unknown>) {
  const before = await dump(db);
  const snapshot = await takeSnapshot(db, kind, id);
  await remove();
  expect(await dump(db)).not.toEqual(before);
  await restoreSnapshot(db, snapshot);
  expect(await dump(db)).toEqual(before);
  return snapshot;
}

describe('annulla dopo un’eliminazione', () => {
  it('intervento: tornano foto, file, km e collegamento alla scadenza', async () => {
    const { db, serviceId } = await setup();
    const snapshot = await roundTrip(db, 'intervento', serviceId, () => deleteServiceRecord(db, serviceId));
    expect([...snapshot.fileNames].sort()).toEqual(['doc-1.pdf', 'foto-1.jpg']);
    // Rimesso: i file servono ancora. Eliminato di nuovo: si possono cancellare.
    expect(await unusedFiles(db, snapshot.fileNames)).toEqual([]);
    await deleteServiceRecord(db, serviceId);
    expect(await unusedFiles(db, snapshot.fileNames)).toEqual(snapshot.fileNames);
  });

  it('scadenza dei lavori: torna il collegamento agli interventi', async () => {
    const { db, vehicleId } = await setup();
    await roundTrip(db, 'piano', 'piano', () => deletePlan(db, 'piano'));
    expect(await listPlans(db, vehicleId)).toHaveLength(1);
  });

  it('rifornimento: torna con la sua lettura dei km', async () => {
    const { db, vehicleId } = await setup();
    await db.runAsync(
      `INSERT INTO fuel_entries (id, vehicle_id, date, km, fuel, liters_cl, total_cents, created_at, updated_at)
       VALUES ('pieno', ?, '2026-03-01', 12000, 'benzina', 4000, 7000, 'x', 'x')`,
      [vehicleId],
    );
    await db.runAsync(
      `INSERT INTO odometer_readings (id, vehicle_id, date, km, source, source_id, created_at, updated_at)
       VALUES ('km-pieno', ?, '2026-03-01', 12000, 'rifornimento', 'pieno', 'x', 'x')`,
      [vehicleId],
    );
    await roundTrip(db, 'rifornimento', 'pieno', () => deleteFuelEntry(db, 'pieno'));
  });

  it('lettura dei km inserita a mano', async () => {
    const { db, vehicleId } = await setup();
    const id = await addManualReading(db, vehicleId, { date: '2026-04-01', km: 13000 });
    await roundTrip(db, 'lettura', id, () => deleteManualReading(db, id));
  });

  it('pagamento nello storico: la scadenza successiva torna a puntarlo', async () => {
    const { db, vehicleId } = await setup();
    const id = await createDeadline(db, vehicleId, {
      type: 'bollo', title: null, dueDate: '2026-05-31', recurrenceMonths: 12, isEstimated: false, notes: null,
    });
    const next = await markDeadlineDone(db, id, { doneDate: '2026-05-20', amountCents: 20000, nextDueDate: '2027-05-31' });
    await roundTrip(db, 'scadenza', id, () => deleteDeadline(db, id));
    expect((await getDeadline(db, next!))?.previousId).toBe(id);
  });

  it('auto intera: torna tutto, scadenze collegate tra loro e foto comprese', async () => {
    const { db, vehicleId } = await setup();
    await createVehicle(db, { ...VEHICLE, name: 'Altra' }, { initialKm: 500, today: '2026-01-01', planKeys: null });
    await setVehiclePhoto(db, vehicleId, 'auto.jpg');
    const bollo = await createDeadline(db, vehicleId, {
      type: 'bollo', title: null, dueDate: '2026-05-31', recurrenceMonths: 12, isEstimated: false, notes: null,
    });
    const next = await markDeadlineDone(db, bollo, { doneDate: '2026-05-20', amountCents: 20000, nextDueDate: '2027-05-31' });
    // La scadenza nuova finisce prima di quella che cita: l'ordine delle righe non deve contare.
    await db.runAsync('UPDATE admin_deadlines SET rowid = 0 WHERE id = ?', [next]);
    await db.runAsync(
      `INSERT INTO fuel_entries (id, vehicle_id, date, km, fuel, liters_cl, total_cents, created_at, updated_at)
       VALUES ('pieno', ?, '2026-03-01', 12000, 'benzina', 4000, 7000, 'x', 'x')`,
      [vehicleId],
    );
    await setVehicleArchived(db, vehicleId, true);
    const snapshot = await roundTrip(db, 'auto', vehicleId, () => deleteVehicle(db, vehicleId));
    expect([...snapshot.fileNames].sort()).toEqual(['auto.jpg', 'doc-1.pdf', 'foto-1.jpg']);
    expect(await unusedFiles(db, snapshot.fileNames)).toEqual([]);
    await deleteVehicle(db, vehicleId);
    expect(await unusedFiles(db, snapshot.fileNames)).toEqual(snapshot.fileNames);
  });

  it('se nel frattempo l’auto è stata eliminata, non rimette niente', async () => {
    const { db, vehicleId, serviceId } = await setup();
    const snapshot = await takeSnapshot(db, 'intervento', serviceId);
    await deleteServiceRecord(db, serviceId);
    await deleteVehicle(db, vehicleId);
    await expect(restoreSnapshot(db, snapshot)).rejects.toThrow();
    expect((await dump(db)).service_records).toEqual([]);
  });
});

it('più eliminazioni insieme («Modifica auto») tornano con un solo «Annulla»', async () => {
  const db = createTestDb();
  await prepareDatabase(db);
  const id = await createVehicle(db, { ...VEHICLE, fuelType: 'benzina_gpl' }, { initialKm: 1000, today: '2026-12-28', planKeys: ['filtro-gpl', 'distribuzione'] });
  const plans = await listPlans(db, id);
  const tank = (await db.getFirstAsync<{ id: string }>("SELECT id FROM admin_deadlines WHERE type = 'serbatoio_gpl'"))!;
  const before = await dump(db);
  const snapshots = [];
  for (const plan of plans) snapshots.push(await takeSnapshot(db, 'piano', plan.id));
  snapshots.push(await takeSnapshot(db, 'scadenza', tank.id));
  for (const plan of plans) await deletePlan(db, plan.id);
  await deleteDeadline(db, tank.id);
  await restoreSnapshot(db, mergeSnapshots(snapshots));
  expect(plans).toHaveLength(2);
  expect(await dump(db)).toEqual(before);
});
