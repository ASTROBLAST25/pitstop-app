/**
 * Cambio gomme nel database (v1.1): migrazione v4→v5 della tabella delle scadenze, creazione dei
 * due promemoria insieme, "segna come montate" con la spesa nei costi (SPEC.md §5.x, §7.4).
 */
import { createTestDb } from '@/test-utils/node-db';
import { createOldVehicle } from '@/test-utils/old-vehicle';
import type { DeadlineInput } from '@/domain/deadline';
import { proposeNextDue } from '@/domain/schedule';
import type { VehicleInput } from '@/domain/vehicle';

import { listCostEntries } from '../costs';
import { prepareDatabase, runMigrations, type Db } from '../database';
import { createDeadline, createDeadlines, deleteDeadline, getDeadline, listOpenDeadlines, markDeadlineDone } from '../deadlines';
import { MIGRATIONS } from '../migrations';
import { saveServiceRecord } from '../services';
import { createVehicle, deleteVehicle } from '../vehicles';

jest.mock('../ids', () => {
  let counter = 0;
  return { newId: () => `id-${++counter}` };
});

const VEHICLE: VehicleInput = {
  name: 'Punto',
  make: 'Fiat',
  model: 'Grande Punto 1.4 8V GPL',
  year: 2011,
  fuelType: 'benzina_gpl',
  timingDrive: null,
  hasAdblue: false,
  plate: null,
  registrationDate: '2011-03-15',
  notes: null,
};

const WINTER: DeadlineInput = {
  type: 'gomme_invernali',
  title: null,
  dueDate: '2027-11-15',
  recurrenceMonths: 12,
  isEstimated: false,
  notes: null,
};
const SUMMER: DeadlineInput = { ...WINTER, type: 'gomme_estive', dueDate: '2027-05-15' };

async function freshDb(): Promise<Db> {
  const db = createTestDb();
  await prepareDatabase(db);
  return db;
}

const insertRaw = (db: Db, id: string, vehicleId: string, type: string, title: string | null) =>
  db.runAsync(
    `INSERT INTO admin_deadlines (id, vehicle_id, type, title, due_date, recurrence_months, is_estimated, status,
       done_date, amount_cents, previous_id, notes, created_at, updated_at)
     VALUES (?, ?, ?, ?, '2027-01-31', 12, 0, 'aperta', NULL, NULL, NULL, NULL, 'x', 'x')`,
    [id, vehicleId, type, title],
  );

describe('migrazione dalla versione 4 alla 5', () => {
  it('conserva tutte le scadenze, i collegamenti e le regole, e accetta le gomme', async () => {
    const db = createTestDb();
    await db.execAsync('PRAGMA foreign_keys = ON');
    await runMigrations(db, MIGRATIONS.slice(0, 4));
    const vehicleId = await createOldVehicle(db, VEHICLE, 193_000, '2026-11-20');
    // Una catena "pagata → successiva", una scadenza "altro" e una da completare.
    await db.execAsync(`
      INSERT INTO admin_deadlines (id, vehicle_id, type, title, due_date, recurrence_months, is_estimated, status,
        done_date, amount_cents, previous_id, notes, created_at, updated_at) VALUES
        ('d1', '${vehicleId}', 'bollo', NULL, '2026-01-31', 12, 0, 'fatta', '2026-01-20', 21500, NULL, 'pagato in tabaccheria', 'a', 'b'),
        ('d2', '${vehicleId}', 'bollo', NULL, '2027-01-31', 12, 0, 'aperta', NULL, NULL, 'd1', NULL, 'c', 'd'),
        ('d3', '${vehicleId}', 'altro', 'Telepass', NULL, NULL, 1, 'aperta', NULL, NULL, NULL, NULL, 'e', 'f'),
        ('d4', '${vehicleId}', 'revisione', NULL, '2027-03-31', 24, 1, 'aperta', NULL, NULL, NULL, NULL, 'g', 'h');
    `);
    const before = await db.getAllAsync('SELECT * FROM admin_deadlines ORDER BY id');

    const backup = jest.fn(async () => undefined);
    expect(await runMigrations(db, MIGRATIONS.slice(0, 5), backup)).toEqual({ from: 4, to: 5 });
    expect(backup).toHaveBeenCalledWith(4);

    expect(await db.getAllAsync('SELECT * FROM admin_deadlines ORDER BY id')).toEqual(before);
    expect(await db.getAllAsync('PRAGMA foreign_key_check')).toEqual([]);
    const objects = await db.getAllAsync<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE name LIKE '%admin_deadlines%' ORDER BY name",
    );
    expect(objects.map((o) => o.name)).toEqual([
      'admin_deadlines',
      'idx_admin_deadlines_one_open',
      'idx_admin_deadlines_vehicle',
      'sqlite_autoindex_admin_deadlines_1',
    ]);
    // Nessuna tabella punta più alla vecchia copia.
    expect(await db.getAllAsync("SELECT name FROM sqlite_master WHERE sql LIKE '%admin_deadlines_v4%'")).toEqual([]);

    // Le regole di prima valgono ancora.
    await expect(insertRaw(db, 'x1', vehicleId, 'bollo', null)).rejects.toThrow(/UNIQUE/);
    await expect(insertRaw(db, 'x2', vehicleId, 'patente', null)).rejects.toThrow(/CHECK/);
    await expect(insertRaw(db, 'x3', vehicleId, 'altro', null)).rejects.toThrow(/CHECK/);
    await expect(insertRaw(db, 'x4', 'non-esiste', 'gomme_estive', null)).rejects.toThrow(/FOREIGN KEY/);
    await insertRaw(db, 'x5', vehicleId, 'altro', 'Garage');
    // I tipi nuovi.
    await insertRaw(db, 'g1', vehicleId, 'gomme_invernali', null);
    await insertRaw(db, 'g2', vehicleId, 'gomme_estive', null);
    await expect(insertRaw(db, 'g3', vehicleId, 'gomme_invernali', null)).rejects.toThrow(/UNIQUE/);

    // Il collegamento alla precedente punta alla tabella nuova.
    await deleteDeadline(db, 'd1');
    expect(await getDeadline(db, 'd2')).toMatchObject({ previousId: null, status: 'aperta' });
    // Eliminare il veicolo elimina ancora le sue scadenze.
    await deleteVehicle(db, vehicleId);
    expect(await db.getFirstAsync('SELECT COUNT(*) AS n FROM admin_deadlines')).toEqual({ n: 0 });
  });
});

describe('promemoria del cambio gomme', () => {
  it('si creano insieme', async () => {
    const db = await freshDb();
    const vehicleId = await createVehicle(db, VEHICLE, { initialKm: 193_000, today: '2026-12-08', planKeys: null });
    const ids = await createDeadlines(db, vehicleId, [WINTER, SUMMER]);
    expect(ids).toHaveLength(2);
    const open = await listOpenDeadlines(db, vehicleId);
    expect(open.map((d) => [d.type, d.dueDate, d.recurrenceMonths])).toEqual(
      expect.arrayContaining([
        ['gomme_invernali', '2027-11-15', 12],
        ['gomme_estive', '2027-05-15', 12],
      ]),
    );
  });

  it('se uno non si può salvare, non se ne salva nessuno', async () => {
    const db = await freshDb();
    const vehicleId = await createVehicle(db, VEHICLE, { initialKm: 193_000, today: '2026-12-08', planKeys: null });
    await createDeadline(db, vehicleId, WINTER);
    await expect(createDeadlines(db, vehicleId, [SUMMER, WINTER])).rejects.toThrow('C\'è già una scadenza "Gomme invernali" aperta');
    expect((await listOpenDeadlines(db, vehicleId)).map((d) => d.type)).toEqual(['gomme_invernali']);
  });

  it('"Segna come montate": passa all\'anno dopo e la spesa va nei costi delle gomme', async () => {
    const db = await freshDb();
    const vehicleId = await createVehicle(db, VEHICLE, { initialKm: 193_000, today: '2026-12-08', planKeys: null });
    const [winterId] = await createDeadlines(db, vehicleId, [WINTER, SUMMER]);
    const nextDueDate = proposeNextDue('gomme_invernali', WINTER.dueDate, '2027-11-02', 12);
    expect(nextDueDate).toBe('2028-11-15');
    const nextId = await markDeadlineDone(db, winterId, { doneDate: '2027-11-02', amountCents: 6_000, nextDueDate });
    expect(await getDeadline(db, winterId)).toMatchObject({ status: 'fatta', doneDate: '2027-11-02', amountCents: 6_000 });
    expect(await getDeadline(db, nextId!)).toMatchObject({
      type: 'gomme_invernali',
      status: 'aperta',
      dueDate: '2028-11-15',
      recurrenceMonths: 12,
      previousId: winterId,
    });
    expect(await listCostEntries(db, vehicleId)).toEqual([
      expect.objectContaining({ source: 'scadenza', category: 'gomme', cents: 6_000, date: '2027-11-02', label: 'Gomme invernali' }),
    ]);
  });
});

describe('gomme montate con un intervento "Gomme" (v1.1)', () => {
  const TYRE_SERVICE = {
    date: '2027-04-20',
    km: 200_000,
    category: 'gomme',
    title: 'Gomme',
    workshop: null,
    costCents: 6_000,
    notes: null,
  } as const;

  it("chiude la scadenza scelta alla data dell'intervento e prepara quella dell'anno dopo", async () => {
    const db = await freshDb();
    const vehicleId = await createVehicle(db, VEHICLE, { initialKm: 193_000, today: '2026-12-08', planKeys: null });
    const [winterId, summerId] = await createDeadlines(db, vehicleId, [WINTER, SUMMER]);
    await saveServiceRecord(db, {
      id: null,
      vehicleId,
      input: TYRE_SERVICE,
      addPhotos: [],
      planIds: [],
      removeAttachmentIds: [],
      tyreDeadlineId: summerId,
    });
    const closed = await getDeadline(db, summerId);
    expect(closed).toEqual(expect.objectContaining({ status: 'fatta', doneDate: '2027-04-20', amountCents: null }));
    const open = await listOpenDeadlines(db, vehicleId);
    expect(open.find((d) => d.type === 'gomme_estive')?.dueDate).toBe('2028-05-15');
    // Le invernali non si toccano.
    expect((await getDeadline(db, winterId))?.status).toBe('aperta');
    // Il costo conta una volta sola: quello dell'intervento.
    const costs = await listCostEntries(db, vehicleId);
    expect(costs.map((c) => c.cents)).toEqual([6_000]);
  });

  it("senza data nella scadenza, la prossima è a un anno dal cambio", async () => {
    const db = await freshDb();
    const vehicleId = await createVehicle(db, VEHICLE, { initialKm: 193_000, today: '2026-12-08', planKeys: null });
    const [summerId] = await createDeadlines(db, vehicleId, [{ ...SUMMER, dueDate: null }]);
    await saveServiceRecord(db, {
      id: null,
      vehicleId,
      input: TYRE_SERVICE,
      addPhotos: [],
      planIds: [],
      removeAttachmentIds: [],
      tyreDeadlineId: summerId,
    });
    const open = await listOpenDeadlines(db, vehicleId);
    expect(open.find((d) => d.type === 'gomme_estive')?.dueDate).toBe('2028-04-20');
  });

  it('senza scelta, o con una scadenza già chiusa, non tocca niente', async () => {
    const db = await freshDb();
    const vehicleId = await createVehicle(db, VEHICLE, { initialKm: 193_000, today: '2026-12-08', planKeys: null });
    const [winterId] = await createDeadlines(db, vehicleId, [WINTER]);
    await saveServiceRecord(db, { id: null, vehicleId, input: TYRE_SERVICE, addPhotos: [], planIds: [], removeAttachmentIds: [] });
    expect((await getDeadline(db, winterId))?.status).toBe('aperta');
    await markDeadlineDone(db, winterId, { doneDate: '2026-11-02', amountCents: null, nextDueDate: '2027-11-15' });
    await saveServiceRecord(db, {
      id: null,
      vehicleId,
      input: TYRE_SERVICE,
      addPhotos: [],
      planIds: [],
      removeAttachmentIds: [],
      tyreDeadlineId: winterId,
    });
    expect((await listOpenDeadlines(db, vehicleId)).filter((d) => d.type === 'gomme_invernali')).toHaveLength(1);
  });
});
