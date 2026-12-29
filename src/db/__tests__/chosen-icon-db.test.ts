/** Test: icona a scelta per le scadenze «Altro» e gli interventi con «Altro lavoro» (SPEC.md P122). */
import { exportData, LATEST_SCHEMA_VERSION, replaceAllData, type ScratchDb } from '@/backup/data';
import type { DeadlineInput } from '@/domain/deadline';
import { selectionFromRecord, serviceIcon, type JobPlan, type JobSelection } from '@/domain/jobs';
import type { ServiceInput } from '@/domain/service';
import type { VehicleInput } from '@/domain/vehicle';
import { createTestDb } from '@/test-utils/node-db';
import { createOldVehicle } from '@/test-utils/old-vehicle';
import { ADMIN_ICONS, adminIcon, planIcon } from '@/theme/accents';
import { loadWidgetModel } from '@/widget/model';

import { prepareDatabase, runMigrations, type Db } from '../database';
import { createDeadline, deleteDeadline, getDeadline, markDeadlineDone, updateDeadline } from '../deadlines';
import { MIGRATIONS } from '../migrations';
import { deleteServiceRecord, getServiceRecord, listServiceRecords, saveServiceRecord } from '../services';
import { restoreSnapshot, takeSnapshot } from '../undo';
import { createVehicle } from '../vehicles';

jest.mock('../ids', () => {
  let counter = 0;
  return { newId: () => `id-${++counter}` };
});

const CAR: VehicleInput = {
  name: 'Panda', make: 'Fiat', model: 'Panda', year: 2015, fuelType: 'benzina', timingDrive: 'catena',
  hasAdblue: false, plate: null, registrationDate: null, notes: null,
};
const TODAY = '2026-12-29';
const PASS: DeadlineInput = {
  type: 'altro', title: 'Prova garage', dueDate: '2027-01-10', recurrenceMonths: 12, isEstimated: false, notes: null,
};
const MIRROR: ServiceInput = {
  date: TODAY, km: 90_100, category: 'altro', title: 'Specchietto rotto', workshop: null, costCents: 4_000, notes: null,
};
const openScratch = async (): Promise<ScratchDb> => ({ db: createTestDb(), close: async () => undefined });

async function setup(): Promise<{ db: Db; vehicleId: string }> {
  const db = createTestDb();
  await prepareDatabase(db);
  return { db, vehicleId: await createVehicle(db, CAR, { initialKm: 90_000, today: TODAY, planKeys: null }) };
}

const save = (db: Db, vehicleId: string, input: ServiceInput, id: string | null = null) =>
  saveServiceRecord(db, { id, vehicleId, input, addPhotos: [], removeAttachmentIds: [], planIds: [] });

/** Un database con la struttura 16 e due righe dentro, scritte a mano. */
async function oldDb(): Promise<Db> {
  const db = createTestDb();
  await db.execAsync('PRAGMA foreign_keys = ON;');
  await runMigrations(db, MIGRATIONS.filter((m) => m.version <= 16));
  const vehicleId = await createOldVehicle(db, CAR, 90_000, '2026-12-01');
  await db.runAsync(
    `INSERT INTO admin_deadlines (id, vehicle_id, type, title, due_date, recurrence_months, is_estimated, status, notes, created_at, updated_at)
     VALUES ('d1', ?, 'altro', 'Abbonamento', '2027-02-01', 12, 0, 'aperta', 'nota', 'x', 'x')`,
    [vehicleId],
  );
  await db.runAsync(
    `INSERT INTO service_records (id, vehicle_id, date, km, category, title, workshop, cost_cents, notes, created_at, updated_at)
     VALUES ('s1', ?, '2026-12-02', 90050, 'altro', 'Lavaggio', NULL, 1500, 'nota', 'x', 'x')`,
    [vehicleId],
  );
  return db;
}

describe('struttura 17', () => {
  test('i dati di prima restano uguali, con icona vuota', async () => {
    const db = await oldDb();
    const before = {
      d: await db.getFirstAsync<object>("SELECT * FROM admin_deadlines WHERE id = 'd1'"),
      s: await db.getFirstAsync<object>("SELECT * FROM service_records WHERE id = 's1'"),
    };
    await runMigrations(db, MIGRATIONS);
    expect(await db.getFirstAsync("SELECT * FROM admin_deadlines WHERE id = 'd1'")).toEqual({ ...before.d, icon: null });
    expect(await db.getFirstAsync("SELECT * FROM service_records WHERE id = 's1'")).toEqual({ ...before.s, icon: null });
  });

  test('un backup della struttura 16 si ripristina', async () => {
    const data = await exportData(await oldDb());
    const { db } = await setup();
    await replaceAllData(db, data, { schemaVersion: 16 }, openScratch);
    expect(await getDeadline(db, 'd1')).toMatchObject({ title: 'Abbonamento', icon: null });
    expect(await getServiceRecord(db, 's1')).toMatchObject({ title: 'Lavaggio', icon: null });
  });

  test('backup e ripristino di oggi tengono le icone', async () => {
    const source = await setup();
    const deadlineId = await createDeadline(source.db, source.vehicleId, { ...PASS, icon: 'garage' });
    const { id } = await save(source.db, source.vehicleId, { ...MIRROR, icon: 'side_mirror' });
    const target = await setup();
    await replaceAllData(target.db, await exportData(source.db), { schemaVersion: LATEST_SCHEMA_VERSION }, openScratch);
    expect((await getDeadline(target.db, deadlineId))?.icon).toBe('garage');
    expect((await getServiceRecord(target.db, id))?.icon).toBe('side_mirror');
  });
});

describe('scadenze', () => {
  test('si salva, si cambia, si toglie; senza icona nel salvataggio resta com\'è', async () => {
    const { db, vehicleId } = await setup();
    const id = await createDeadline(db, vehicleId, { ...PASS, icon: 'garage' });
    const icon = async () => (await getDeadline(db, id))?.icon;
    expect(await icon()).toBe('garage');
    await updateDeadline(db, id, { ...PASS, title: 'Altro nome' });
    expect(await icon()).toBe('garage');
    expect((await getDeadline(db, id))?.title).toBe('Altro nome');
    await updateDeadline(db, id, { ...PASS, icon: 'road' });
    expect(await icon()).toBe('road');
    await updateDeadline(db, id, { ...PASS, icon: null });
    expect(await icon()).toBeNull();
    expect((await getDeadline(db, await createDeadline(db, vehicleId, PASS)))?.icon).toBeNull();
  });

  test('segnata come fatta, la successiva e quella nello storico tengono l\'icona', async () => {
    const { db, vehicleId } = await setup();
    const id = await createDeadline(db, vehicleId, { ...PASS, icon: 'garage' });
    const next = await markDeadlineDone(db, id, { doneDate: TODAY, amountCents: 5_000, nextDueDate: '2028-01-10' });
    expect(await getDeadline(db, next!)).toMatchObject({ status: 'aperta', icon: 'garage' });
    expect(await getDeadline(db, id)).toMatchObject({ status: 'fatta', icon: 'garage' });
  });

  test('icona mostrata: quella scelta solo per «Altro»; sconosciuta o assente, il calendario', () => {
    expect(adminIcon('altro', 'garage')).toBe('garage');
    expect(adminIcon('altro')).toBe(ADMIN_ICONS.altro);
    expect(adminIcon('altro', 'icona_del_futuro')).toBe(ADMIN_ICONS.altro);
    expect(adminIcon('bollo', 'garage')).toBe(ADMIN_ICONS.bollo);
  });

  test('il widget mostra l\'icona scelta', async () => {
    const { db, vehicleId } = await setup();
    await createDeadline(db, vehicleId, { ...PASS, icon: 'side_mirror' });
    const model = await loadWidgetModel(db, TODAY);
    expect(model.kind === 'vehicle' && model.rows.map((r) => [r.title, r.icon])).toEqual([['Prova garage', 'side_mirror']]);
  });
});

describe('interventi', () => {
  test('si salva, resta se il modulo non la manda, si toglie', async () => {
    const { db, vehicleId } = await setup();
    const { id } = await save(db, vehicleId, { ...MIRROR, icon: 'side_mirror' });
    expect((await listServiceRecords(db, vehicleId))[0].icon).toBe('side_mirror');
    await save(db, vehicleId, { ...MIRROR, costCents: 5_000 }, id);
    expect(await getServiceRecord(db, id)).toMatchObject({ icon: 'side_mirror', costCents: 5_000 });
    await save(db, vehicleId, { ...MIRROR, icon: null }, id);
    expect((await getServiceRecord(db, id))?.icon).toBeNull();
  });

  test('icona sconosciuta: quella del gruppo', () => {
    expect(planIcon({ category: 'altro', templateItemKey: null, icon: 'icona_del_futuro' })).toBe('more_horiz');
  });

  test('«Annulla» dopo l\'eliminazione rimette le icone', async () => {
    const { db, vehicleId } = await setup();
    const deadlineId = await createDeadline(db, vehicleId, { ...PASS, icon: 'garage' });
    const { id } = await save(db, vehicleId, { ...MIRROR, icon: 'side_mirror' });
    const snapshots = [await takeSnapshot(db, 'scadenza', deadlineId), await takeSnapshot(db, 'intervento', id)];
    await deleteDeadline(db, deadlineId);
    await deleteServiceRecord(db, id);
    for (const s of snapshots) await restoreSnapshot(db, s);
    expect((await getDeadline(db, deadlineId))?.icon).toBe('garage');
    expect((await getServiceRecord(db, id))?.icon).toBe('side_mirror');
  });
});

describe('serviceIcon', () => {
  const sel = (categories: string[], planIds: string[] = []): JobSelection => ({ categories, planIds, altroText: '' });

  test('con «Altro lavoro»: quella del modulo', () => {
    expect(serviceIcon('garage', null, sel(['altro']))).toBe('garage');
    expect(serviceIcon(null, sel(['altro']), sel(['altro']))).toBeNull();
  });

  test('senza «Altro lavoro»: nessuna, anche se era stata scelta prima di togliere la spunta', () => {
    expect(serviceIcon('garage', null, sel(['freni']))).toBeNull();
    expect(serviceIcon('garage', sel(['altro']), sel(['freni']))).toBeNull();
  });

  test('intervento nato con «Ricordamelo di nuovo»: riaperto senza «Altro lavoro», l\'icona non si perde', () => {
    const plan: JobPlan = {
      id: 'p1', name: 'Specchietto rotto', category: 'altro', serviceSlot: 'parte', active: true, position: 0, templateItemKey: null,
    };
    const start = selectionFromRecord({ category: 'altro', title: 'Specchietto rotto' }, ['p1'], [plan], [
      { key: 'altro', label: 'Altro', hidden: false },
    ]);
    expect(start.categories).not.toContain('altro');
    expect(serviceIcon('side_mirror', start, start)).toBeUndefined();
    expect(serviceIcon('side_mirror', start, sel(['freni']))).toBeNull();
  });
});
