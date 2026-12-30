/**
 * Test del database con SQLite in memoria: migrazioni, veicoli, cancellazione a cascata,
 * impostazioni (SPEC.md §5.3, §5.4).
 */
import { createTestDb } from '@/test-utils/node-db';
import { createOldVehicle } from '@/test-utils/old-vehicle';

import { getSchemaVersion, prepareDatabase, runMigrations, type Db } from '../database';
import { MIGRATIONS } from '../migrations';
import { listReadings, getCurrentKm } from '../odometer';
import { getSetting, setSetting, SETTING_KEYS } from '../settings';
import {
  addGplTankDeadline,
  dismissGplTankDeadline,
  lacksGplTankDeadline,
  createVehicle,
  deleteVehicle,
  findVehiclesWithPlate,
  getDeletionSummary,
  getEditableInitialReading,
  getVehicle,
  listVehicles,
  setVehicleArchived,
  setVehiclePhoto,
  updateVehicleAndInitialKm,
} from '../vehicles';
import type { VehicleInput } from '@/domain/vehicle';
import { proposePlans } from '@/domain/standard-plans';
import { listOpenDeadlines } from '../deadlines';
import { loadVehicleDues } from '../dues';
import { listPlans } from '../plans';

jest.mock('../ids', () => {
  let counter = 0;
  return { newId: () => `id-${++counter}` };
});

const INPUT: VehicleInput = {
  name: 'Punto',
  make: 'Fiat',
  model: 'Grande Punto 1.4 8V GPL',
  year: 2011,
  fuelType: 'benzina_gpl',
  timingDrive: null,
  hasAdblue: false,
  plate: 'AB123CD',
  registrationDate: '2011-03-15',
  notes: null,
};

async function freshDb(): Promise<Db> {
  const db = createTestDb();
  await prepareDatabase(db);
  return db;
}

const LATEST = MIGRATIONS[MIGRATIONS.length - 1].version;

describe('migrazioni', () => {
  it('portano un database vuoto all\'ultima versione', async () => {
    const db = createTestDb();
    const result = await runMigrations(db);
    expect(result).toEqual({ from: 0, to: LATEST });
    expect(await getSchemaVersion(db)).toBe(result.to);
  });

  it('non rifanno nulla se il database è aggiornato e non chiamano la copia di sicurezza', async () => {
    const db = await freshDb();
    const backup = jest.fn();
    expect(await runMigrations(db, MIGRATIONS, backup)).toEqual({ from: LATEST, to: LATEST });
    expect(backup).not.toHaveBeenCalled();
  });

  it('chiamano la copia di sicurezza prima di migrare un database con dati', async () => {
    const db = await freshDb();
    const backup = jest.fn(async () => undefined);
    const next = [...MIGRATIONS, { version: LATEST + 1, name: 'prova', sql: 'CREATE TABLE prova (id TEXT);' }];
    expect(await runMigrations(db, next, backup)).toEqual({ from: LATEST, to: LATEST + 1 });
    expect(backup).toHaveBeenCalledWith(LATEST);
  });

  it('una migrazione fallita non lascia modifiche a metà', async () => {
    const db = await freshDb();
    const broken = [
      ...MIGRATIONS,
      { version: LATEST + 1, name: 'rotta', sql: 'CREATE TABLE ok (id TEXT); SELECT * FROM non_esiste;' },
    ];
    await expect(runMigrations(db, broken)).rejects.toThrow();
    expect(await getSchemaVersion(db)).toBe(LATEST);
    expect(await db.getFirstAsync("SELECT name FROM sqlite_master WHERE name = 'ok'")).toBeNull();
  });

  it('dalla versione 1 alla 2 conservano veicoli e letture e aggiungono interventi e foto', async () => {
    const db = createTestDb();
    await db.execAsync('PRAGMA foreign_keys = ON');
    await runMigrations(db, MIGRATIONS.slice(0, 1));
    const id = await createOldVehicle(db, INPUT, 193000, '2026-12-07');

    const backup = jest.fn(async () => undefined);
    expect(await runMigrations(db, MIGRATIONS.slice(0, 2), backup)).toEqual({ from: 1, to: 2 });
    expect(backup).toHaveBeenCalledWith(1);
    expect(await getVehicle(db, id)).toMatchObject({ name: 'Punto' });
    expect(await getCurrentKm(db, id)).toEqual({ km: 193000, date: '2026-12-07' });
    const tables = await db.getAllAsync<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('service_records', 'attachments') ORDER BY name",
    );
    expect(tables.map((t) => t.name)).toEqual(['attachments', 'service_records']);
  });

  it('rifiutano un database creato da una versione più nuova', async () => {
    const db = await freshDb();
    await db.execAsync('PRAGMA user_version = 99');
    await expect(runMigrations(db)).rejects.toThrow(/più nuova/);
  });
});

describe('veicoli', () => {
  it('creare un veicolo salva anche la lettura iniziale dei km', async () => {
    const db = await freshDb();
    const id = await createVehicle(db, INPUT, { initialKm: 193000, today: '2026-12-07', planKeys: null });
    const vehicle = await getVehicle(db, id);
    expect(vehicle).toMatchObject({ ...INPUT, templateKey: null, archived: false });
    expect(await getCurrentKm(db, id)).toEqual({ km: 193000, date: '2026-12-07' });
    expect((await listReadings(db, id))[0]).toMatchObject({ source: 'iniziale', km: 193000 });
  });

  it('elenca prima gli attivi e poi gli archiviati, con i km attuali', async () => {
    const db = await freshDb();
    const a = await createVehicle(db, INPUT, { initialKm: 1000, today: '2026-12-07', planKeys: null });
    const b = await createVehicle(db, { ...INPUT, name: 'Panda', plate: null }, { initialKm: 50, today: '2026-12-07', planKeys: null });
    await setVehicleArchived(db, a, true);
    const list = await listVehicles(db);
    expect(list.map((v) => [v.id, v.archived, v.currentKm])).toEqual([
      [b, false, 50],
      [a, true, 1000],
    ]);
  });

  it('eliminare un veicolo cancella a cascata le sue letture km', async () => {
    const db = await freshDb();
    const id = await createVehicle(db, INPUT, { initialKm: 193000, today: '2026-12-07', planKeys: null });
    expect(await getDeletionSummary(db, id)).toEqual({ readings: 1, services: 0, photos: 0, plans: 0, deadlines: 0, fuel: 0 });
    expect(await deleteVehicle(db, id)).toEqual([]);
    expect(await getVehicle(db, id)).toBeNull();
    const orphans = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM odometer_readings');
    expect(orphans?.n).toBe(0);
  });

  it("foto dell'auto (P62): si mette, si cambia restituendo la vecchia, si toglie, va via con il veicolo", async () => {
    const db = await freshDb();
    const id = await createVehicle(db, INPUT, { initialKm: 1, today: '2026-12-07', planKeys: null });
    expect((await getVehicle(db, id))?.photoFile).toBeNull();
    expect(await setVehiclePhoto(db, id, 'auto-1.jpg')).toBeNull();
    expect((await getVehicle(db, id))?.photoFile).toBe('auto-1.jpg');
    expect(await setVehiclePhoto(db, id, 'auto-2.jpg')).toBe('auto-1.jpg');
    expect((await listVehicles(db))[0].photoFile).toBe('auto-2.jpg');
    expect(await setVehiclePhoto(db, id, null)).toBe('auto-2.jpg');
    expect((await getVehicle(db, id))?.photoFile).toBeNull();
    await setVehiclePhoto(db, id, 'auto-3.jpg');
    expect(await deleteVehicle(db, id)).toEqual(['auto-3.jpg']);
    await expect(setVehiclePhoto(db, id, 'x.jpg')).rejects.toThrow('Auto non trovata.');
  });

  it('trova altri veicoli con la stessa targa, escluso sé stesso', async () => {
    const db = await freshDb();
    const id = await createVehicle(db, INPUT, { initialKm: 1, today: '2026-12-07', planKeys: null });
    expect(await findVehiclesWithPlate(db, 'AB123CD', null)).toHaveLength(1);
    expect(await findVehiclesWithPlate(db, 'AB123CD', id)).toHaveLength(0);
  });

  it('i km iniziali si correggono solo finché c\'è la sola lettura iniziale', async () => {
    const db = await freshDb();
    const id = await createVehicle(db, INPUT, { initialKm: 19300, today: '2026-12-07', planKeys: null });
    expect(await getEditableInitialReading(db, id)).toMatchObject({ km: 19300 });

    await updateVehicleAndInitialKm(db, id, { ...INPUT, name: 'Puntina' }, 193000, '2026-12-07');
    expect((await getVehicle(db, id))?.name).toBe('Puntina');
    expect(await getCurrentKm(db, id)).toMatchObject({ km: 193000 });

    await db.runAsync(
      "INSERT INTO odometer_readings (id, vehicle_id, date, km, source, created_at, updated_at) VALUES ('x', ?, '2026-12-07', 193500, 'manuale', '', '')",
      [id],
    );
    expect(await getEditableInitialReading(db, id)).toBeNull();
  });
});

describe('impostazioni', () => {
  it('salvano e rileggono valori JSON', async () => {
    const db = await freshDb();
    expect(await getSetting(db, SETTING_KEYS.onboardingDone)).toBeNull();
    await setSetting(db, SETTING_KEYS.onboardingDone, true);
    await setSetting(db, SETTING_KEYS.selectedVehicleId, 'abc');
    await setSetting(db, SETTING_KEYS.selectedVehicleId, 'def');
    expect(await getSetting(db, SETTING_KEYS.onboardingDone)).toBe(true);
    expect(await getSetting(db, SETTING_KEYS.selectedVehicleId)).toBe('def');
  });
});

describe('auto nuova (v1.1, P47)', () => {
  const NEW_CAR: VehicleInput = { ...INPUT, plate: null, registrationDate: '2026-03-10', timingDrive: 'cinghia' };
  const keys = proposePlans('benzina_gpl', { timingDrive: 'cinghia', hasAdblue: false }).map((p) => p.key);

  it("i piani partono dall'immatricolazione a 0 km; revisione e serbatoio GPL certi; restano assicurazione e bollo", async () => {
    const db = await freshDb();
    const id = await createVehicle(db, NEW_CAR, { initialKm: 4200, today: '2026-12-09', planKeys: keys, isNew: true });

    const plans = await listPlans(db, id);
    expect(plans.length).toBe(keys.length);
    for (const p of plans) {
      expect(p.baselineDate).toBe('2026-03-10');
      expect(p.baselineKm).toBe(p.intervalKm !== null ? 0 : null);
    }
    const deadlines = await listOpenDeadlines(db, id);
    const byType = new Map(deadlines.map((d) => [d.type, d]));
    expect(byType.get('revisione')).toMatchObject({ dueDate: '2030-03-31', isEstimated: false });
    expect(byType.get('serbatoio_gpl')).toMatchObject({ dueDate: '2036-03-10', isEstimated: false });
    expect(byType.get('assicurazione')?.dueDate).toBeNull();
    expect(byType.get('bollo')?.dueDate).toBeNull();

    const dues = await loadVehicleDues(db, id, '2026-12-09');
    expect(dues.plans.filter((d) => d.status === 'da_completare')).toEqual([]);
    const tagliando = dues.plans.find((d) => d.plan.serviceSlot === 'tagliando');
    expect(tagliando?.status).not.toBe('scaduto');
  });

  it('auto usata: come prima, tutto da completare e revisione stimata', async () => {
    const db = await freshDb();
    const id = await createVehicle(db, NEW_CAR, { initialKm: 4200, today: '2026-12-09', planKeys: keys });
    expect((await listPlans(db, id)).every((p) => p.baselineDate === null && p.baselineKm === null)).toBe(true);
    const revision = (await listOpenDeadlines(db, id)).find((d) => d.type === 'revisione');
    expect(revision).toMatchObject({ dueDate: '2030-03-31', isEstimated: true });
    expect((await listOpenDeadlines(db, id)).find((d) => d.type === 'serbatoio_gpl')?.dueDate).toBeNull();
  });
});

describe('serbatoio GPL aggiunto in «Modifica auto»', () => {
  const tanks = async (db: Db, id: string) => (await listOpenDeadlines(db, id)).filter((d) => d.type === 'serbatoio_gpl');

  it('aggiunge solo il serbatoio, da completare, una volta sola', async () => {
    const db = await freshDb();
    const petrol = { ...INPUT, fuelType: 'benzina' as const };
    const id = await createVehicle(db, petrol, { initialKm: 1000, today: '2026-12-28', planKeys: null });
    await updateVehicleAndInitialKm(db, id, INPUT, null, '2026-12-28');
    expect(await addGplTankDeadline(db, id, '2026-12-28')).toBe(true);
    expect(await addGplTankDeadline(db, id, '2026-12-28')).toBe(false);
    expect((await listOpenDeadlines(db, id)).map((d) => [d.type, d.dueDate])).toEqual([['serbatoio_gpl', null]]);
  });

  it('si propone solo a un’auto a GPL che non l’ha mai avuta, finché non si risponde «Non serve»', async () => {
    const db = await freshDb();
    const create = (fuelType: VehicleInput['fuelType']) =>
      createVehicle(db, { ...INPUT, fuelType }, { initialKm: 1000, today: '2026-12-28', planKeys: null });
    const [gpl, other, petrol] = [await create('benzina_gpl'), await create('benzina_gpl'), await create('benzina')];
    expect(await lacksGplTankDeadline(db, gpl)).toBe(true);
    expect(await lacksGplTankDeadline(db, petrol)).toBe(false);
    expect(await lacksGplTankDeadline(db, 'manca')).toBe(false);
    await dismissGplTankDeadline(db, gpl);
    await dismissGplTankDeadline(db, gpl);
    expect(await lacksGplTankDeadline(db, gpl)).toBe(false);
    expect(await lacksGplTankDeadline(db, other)).toBe(true);
    await addGplTankDeadline(db, other, '2026-12-28');
    expect(await lacksGplTankDeadline(db, other)).toBe(false);
    // Anche se quella che c'è è già chiusa: l'ha avuta.
    await db.runAsync("UPDATE admin_deadlines SET status = 'fatta'");
    expect(await lacksGplTankDeadline(db, other)).toBe(false);
  });

  it('niente per un’auto senza GPL o che non esiste', async () => {
    const db = await freshDb();
    const id = await createVehicle(db, { ...INPUT, fuelType: 'benzina' }, { initialKm: 1000, today: '2026-12-28', planKeys: null });
    expect(await addGplTankDeadline(db, id, '2026-12-28')).toBe(false);
    expect(await addGplTankDeadline(db, 'manca', '2026-12-28')).toBe(false);
    expect(await tanks(db, id)).toEqual([]);
  });
});
