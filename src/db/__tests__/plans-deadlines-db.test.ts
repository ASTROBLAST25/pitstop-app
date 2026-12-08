/**
 * Test di piani e scadenze nel database: migrazione v2→v3, modello Fiat, collegamento
 * intervento-piano, "segna come fatta", una sola scadenza aperta per tipo (SPEC.md §5.3, §5.5, §7.3, §7.4).
 */
import { createTestDb } from '@/test-utils/node-db';
import type { ServiceInput } from '@/domain/service';
import { FIAT_GRANDE_PUNTO_GPL, KIA_RIO_IV_GPL } from '@/domain/templates';
import type { VehicleInput } from '@/domain/vehicle';

import { prepareDatabase, runMigrations, type Db } from '../database';
import {
  createDeadline,
  deleteDeadline,
  getDeadline,
  listDeadlineHistory,
  listOpenDeadlines,
  markDeadlineDone,
  recordPastDone,
} from '../deadlines';
import { MIGRATIONS } from '../migrations';
import { addManualReading, deleteManualReading, listReadings } from '../odometer';
import {
  copyPlans,
  createPlan,
  deletePlan,
  getPlan,
  listPlanServices,
  listPlans,
  listServicePlans,
  setPlanActive,
} from '../plans';
import { deleteServiceRecord, listAttachments, saveServiceRecord } from '../services';
import { applyTemplateToVehicle, createVehicle, deleteVehicle, getDeletionSummary, updateVehicleAndInitialKm } from '../vehicles';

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
  plate: null,
  registrationDate: '2011-03-15',
  notes: null,
};

const SERVICE: ServiceInput = {
  date: '2026-12-01',
  km: 193_500,
  category: 'olio_filtri',
  title: 'Cambio olio',
  workshop: null,
  costCents: null,
  notes: null,
};

async function freshDb(): Promise<Db> {
  const db = createTestDb();
  await prepareDatabase(db);
  return db;
}

async function withTemplate(db: Db): Promise<string> {
  return createVehicle(db, VEHICLE, { initialKm: 193_000, today: '2026-12-07', templateKey: FIAT_GRANDE_PUNTO_GPL.key });
}

describe('migrazione dalla versione 2 alla 3', () => {
  it('conserva veicoli, interventi e foto; il modello si applica dopo con il pulsante', async () => {
    const db = createTestDb();
    await db.execAsync('PRAGMA foreign_keys = ON');
    await runMigrations(db, MIGRATIONS.slice(0, 2));
    await db.execAsync(`
      INSERT INTO vehicles (id, name, make, model, year, fuel_type, plate, registration_date, template_key, archived, notes, created_at, updated_at)
      VALUES ('v1', 'Punto', 'Fiat', 'Grande Punto', 2011, 'benzina_gpl', NULL, '2011-03-15', '${FIAT_GRANDE_PUNTO_GPL.key}', 0, NULL, 'x', 'x');
      INSERT INTO odometer_readings (id, vehicle_id, date, km, source, source_id, created_at, updated_at)
      VALUES ('r1', 'v1', '2026-11-20', 193000, 'iniziale', NULL, 'x', 'x');
      INSERT INTO service_records (id, vehicle_id, date, km, category, title, workshop, cost_cents, notes, created_at, updated_at)
      VALUES ('s1', 'v1', '2026-12-01', 193500, 'tagliando', 'Tagliando', NULL, 28000, NULL, 'x', 'x');
      INSERT INTO attachments (id, service_record_id, file_name, width, height, size_bytes, position, created_at, updated_at)
      VALUES ('a1', 's1', 'f.jpg', 10, 10, 100, 0, 'x', 'x');
    `);

    const backup = jest.fn(async () => undefined);
    expect(await runMigrations(db, MIGRATIONS.slice(0, 3), backup)).toEqual({ from: 2, to: 3 });
    expect(backup).toHaveBeenCalledWith(2);
    expect(await listAttachments(db, 's1')).toHaveLength(1);
    expect(await listPlans(db, 'v1')).toEqual([]);

    // Il pulsante "Crea piani e scadenze dal modello" per il veicolo esistente.
    expect(await applyTemplateToVehicle(db, 'v1', '2026-12-07')).toBe(true);
    expect(await listPlans(db, 'v1')).toHaveLength(9);
    expect(await listOpenDeadlines(db, 'v1')).toHaveLength(4);
    // Una seconda volta non duplica nulla.
    expect(await applyTemplateToVehicle(db, 'v1', '2026-12-07')).toBe(false);
    expect(await listPlans(db, 'v1')).toHaveLength(9);
  });
});

describe('modello Kia Rio IV 1.2 Eco GPL (§5.6)', () => {
  it('crea 9 piani da completare e le 4 scadenze', async () => {
    const db = await freshDb();
    const id = await createVehicle(
      db,
      { ...VEHICLE, name: 'Rio', make: 'Kia', model: 'Rio 1.2 Eco GPL', year: 2017, registrationDate: null },
      { initialKm: 60_000, today: '2026-12-08', templateKey: KIA_RIO_IV_GPL.key },
    );
    const plans = await listPlans(db, id);
    expect(plans.map((p) => p.templateItemKey)).toEqual(KIA_RIO_IV_GPL.plans.map((p) => p.key));
    expect(plans.every((p) => p.baselineDate === null && p.active)).toBe(true);
    expect(plans.find((p) => p.templateItemKey === 'candele')).toMatchObject({ intervalKm: 150_000, intervalMonths: null });
    const deadlines = await listOpenDeadlines(db, id);
    expect(deadlines.map((d) => d.type).sort()).toEqual(['assicurazione', 'bollo', 'revisione', 'serbatoio_gpl']);
  });
});

describe('modello Fiat Grande Punto (§5.5)', () => {
  it('crea 9 piani da completare e 4 scadenze, con la revisione stimata', async () => {
    const db = await freshDb();
    const id = await withTemplate(db);
    const plans = await listPlans(db, id);
    expect(plans).toHaveLength(9);
    expect(plans.every((p) => p.baselineDate === null && p.active)).toBe(true);
    expect(plans.map((p) => p.templateItemKey)).toEqual(FIAT_GRANDE_PUNTO_GPL.plans.map((p) => p.key));

    const deadlines = await listOpenDeadlines(db, id);
    expect(deadlines.map((d) => d.type).sort()).toEqual(['assicurazione', 'bollo', 'revisione', 'serbatoio_gpl']);
    const revision = deadlines.find((d) => d.type === 'revisione');
    expect(revision).toMatchObject({ dueDate: '2027-03-31', isEstimated: true, recurrenceMonths: 24 });
    expect(deadlines.find((d) => d.type === 'serbatoio_gpl')).toMatchObject({ dueDate: null, recurrenceMonths: 120 });
    expect(await getDeletionSummary(db, id)).toMatchObject({ plans: 9, deadlines: 4 });
  });

  it('senza immatricolazione la revisione è da completare; aggiungendola diventa stimata', async () => {
    const db = await freshDb();
    const id = await createVehicle(
      db,
      { ...VEHICLE, registrationDate: null },
      { initialKm: 193_000, today: '2026-12-07', templateKey: FIAT_GRANDE_PUNTO_GPL.key },
    );
    const revision = () => listOpenDeadlines(db, id).then((list) => list.find((d) => d.type === 'revisione'));
    expect(await revision()).toMatchObject({ dueDate: null, isEstimated: false });

    await updateVehicleAndInitialKm(db, id, VEHICLE, null, '2026-12-07');
    expect(await revision()).toMatchObject({ dueDate: '2027-03-31', isEstimated: true });

    // Una data confermata dall'utente non viene più toccata.
    const open = (await revision())!;
    await recordPastDone(db, open, '2025-03-12', '2027-03-31');
    await updateVehicleAndInitialKm(db, id, { ...VEHICLE, registrationDate: '2012-06-01' }, null, '2026-12-07');
    expect(await revision()).toMatchObject({ dueDate: '2027-03-31', isEstimated: false });
    expect((await listDeadlineHistory(db, open)).map((d) => d.doneDate)).toEqual(['2025-03-12']);
  });

  it('senza modello non crea niente', async () => {
    const db = await freshDb();
    const id = await createVehicle(db, VEHICLE, { initialKm: 193_000, today: '2026-12-07', templateKey: null });
    expect(await listPlans(db, id)).toEqual([]);
    expect(await listOpenDeadlines(db, id)).toEqual([]);
    expect(await applyTemplateToVehicle(db, id, '2026-12-07')).toBe(false);
  });
});

describe('piani e interventi collegati (§7.3)', () => {
  it('l’intervento collegato diventa la base; eliminandolo il piano torna alla base precedente', async () => {
    const db = await freshDb();
    const vehicleId = await createVehicle(db, VEHICLE, { initialKm: 193_000, today: '2026-11-20', templateKey: null });
    const planId = await createPlan(db, vehicleId, {
      name: 'Olio',
      category: 'olio_filtri',
      intervalKm: 30_000,
      intervalMonths: 24,
      baselineDate: '2025-03-15',
      baselineKm: 182_000,
      notes: null,
    });
    expect((await getPlan(db, planId))?.lastService).toBeNull();

    const saved = await saveServiceRecord(db, {
      id: null,
      vehicleId,
      input: SERVICE,
      addPhotos: [],
      removeAttachmentIds: [],
      planIds: [planId],
    });
    expect((await getPlan(db, planId))?.lastService).toMatchObject({ id: saved.id, date: '2026-12-01', km: 193_500 });
    expect(await listServicePlans(db, saved.id)).toEqual([{ id: planId, name: 'Olio' }]);
    expect(await listPlanServices(db, planId)).toHaveLength(1);

    // In modifica si possono togliere i piani.
    await saveServiceRecord(db, { id: saved.id, vehicleId, input: SERVICE, addPhotos: [], removeAttachmentIds: [], planIds: [] });
    expect((await getPlan(db, planId))?.lastService).toBeNull();

    await saveServiceRecord(db, { id: saved.id, vehicleId, input: SERVICE, addPhotos: [], removeAttachmentIds: [], planIds: [planId] });
    await deleteServiceRecord(db, saved.id);
    const plan = await getPlan(db, planId);
    expect(plan?.lastService).toBeNull();
    expect(plan?.baselineDate).toBe('2025-03-15');
  });

  it('non collega piani di un altro veicolo', async () => {
    const db = await freshDb();
    const a = await createVehicle(db, VEHICLE, { initialKm: 193_000, today: '2026-11-20', templateKey: null });
    const b = await createVehicle(db, { ...VEHICLE, name: 'Altra' }, { initialKm: 50_000, today: '2026-11-20', templateKey: null });
    const planB = await createPlan(db, b, {
      name: 'Olio',
      category: 'olio_filtri',
      intervalKm: 30_000,
      intervalMonths: null,
      baselineDate: null,
      baselineKm: null,
      notes: null,
    });
    const saved = await saveServiceRecord(db, { id: null, vehicleId: a, input: SERVICE, addPhotos: [], removeAttachmentIds: [], planIds: [planB] });
    expect(await listServicePlans(db, saved.id)).toEqual([]);
  });

  it('eliminare un piano lascia gli interventi; disattivare e copiare', async () => {
    const db = await freshDb();
    const a = await withTemplate(db);
    const plans = await listPlans(db, a);
    const saved = await saveServiceRecord(db, {
      id: null,
      vehicleId: a,
      input: SERVICE,
      addPhotos: [],
      removeAttachmentIds: [],
      planIds: [plans[1].id],
    });
    await setPlanActive(db, plans[0].id, false);
    expect((await getPlan(db, plans[0].id))?.active).toBe(false);

    const b = await createVehicle(db, { ...VEHICLE, name: 'Altra' }, { initialKm: 50_000, today: '2026-12-07', templateKey: null });
    expect(await copyPlans(db, a, b, [plans[0].id, plans[1].id])).toBe(2);
    const copied = await listPlans(db, b);
    expect(copied.map((p) => p.name)).toEqual([plans[0].name, plans[1].name]);
    expect(copied.every((p) => p.active && p.baselineDate === null && p.lastService === null)).toBe(true);

    await deletePlan(db, plans[1].id);
    expect(await listServicePlans(db, saved.id)).toEqual([]);
    expect(await listPlans(db, a)).toHaveLength(8);
  });
});

describe('scadenze amministrative (§7.4)', () => {
  it('segna come pagata: chiude e crea la successiva collegata', async () => {
    const db = await freshDb();
    const vehicleId = await withTemplate(db);
    const insurance = (await listOpenDeadlines(db, vehicleId)).find((d) => d.type === 'assicurazione')!;
    const nextId = await markDeadlineDone(db, insurance.id, {
      doneDate: '2027-07-01',
      amountCents: 35_000,
      nextDueDate: '2028-07-05',
    });
    expect(await getDeadline(db, insurance.id)).toMatchObject({ status: 'fatta', doneDate: '2027-07-01', amountCents: 35_000 });
    expect(await getDeadline(db, nextId!)).toMatchObject({
      status: 'aperta',
      type: 'assicurazione',
      dueDate: '2028-07-05',
      recurrenceMonths: 12,
      previousId: insurance.id,
    });
    expect(await listDeadlineHistory(db, (await getDeadline(db, nextId!))!)).toHaveLength(1);
    await expect(markDeadlineDone(db, insurance.id, { doneDate: '2027-07-01', amountCents: null, nextDueDate: null })).rejects.toThrow(
      'non è più aperta',
    );
  });

  it('una sola scadenza aperta per tipo, tranne "altro"', async () => {
    const db = await freshDb();
    const vehicleId = await withTemplate(db);
    await expect(
      createDeadline(db, vehicleId, { type: 'bollo', title: null, dueDate: '2027-01-31', recurrenceMonths: 12, isEstimated: false, notes: null }),
    ).rejects.toThrow('C\'è già una scadenza "Bollo" aperta');
    const altro = { type: 'altro' as const, title: 'Telepass', dueDate: '2027-05-01', recurrenceMonths: null, isEstimated: false, notes: null };
    await createDeadline(db, vehicleId, altro);
    await createDeadline(db, vehicleId, { ...altro, title: 'Garage' });
    expect(await listOpenDeadlines(db, vehicleId)).toHaveLength(6);
  });

  it('eliminare una scadenza fatta non rompe la successiva', async () => {
    const db = await freshDb();
    const vehicleId = await withTemplate(db);
    const bollo = (await listOpenDeadlines(db, vehicleId)).find((d) => d.type === 'bollo')!;
    const nextId = await markDeadlineDone(db, bollo.id, { doneDate: '2026-12-01', amountCents: 20_000, nextDueDate: '2027-12-31' });
    await deleteDeadline(db, bollo.id);
    expect(await getDeadline(db, nextId!)).toMatchObject({ previousId: null, status: 'aperta' });
  });

  it('eliminare il veicolo elimina piani e scadenze', async () => {
    const db = await freshDb();
    const vehicleId = await withTemplate(db);
    await deleteVehicle(db, vehicleId);
    const counts = await db.getFirstAsync<{ p: number; d: number }>(
      'SELECT (SELECT COUNT(*) FROM maintenance_plans) AS p, (SELECT COUNT(*) FROM admin_deadlines) AS d',
    );
    expect(counts).toEqual({ p: 0, d: 0 });
  });
});

describe('letture manuali ("Aggiorna km")', () => {
  it('si aggiungono e si eliminano solo quelle manuali', async () => {
    const db = await freshDb();
    const vehicleId = await createVehicle(db, VEHICLE, { initialKm: 193_000, today: '2026-11-20', templateKey: null });
    const manualId = await addManualReading(db, vehicleId, { date: '2026-12-07', km: 193_400 });
    const initial = (await listReadings(db, vehicleId)).find((r) => r.source === 'iniziale')!;
    await deleteManualReading(db, initial.id);
    await deleteManualReading(db, manualId);
    expect((await listReadings(db, vehicleId)).map((r) => r.source)).toEqual(['iniziale']);
  });
});
