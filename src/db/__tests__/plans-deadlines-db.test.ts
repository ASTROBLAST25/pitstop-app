/**
 * Test di piani e scadenze nel database: migrazione v2→v3, piani proposti, collegamento
 * intervento-piano, "segna come fatta", una sola scadenza aperta per tipo (SPEC.md §5.3, §5.5, §7.3, §7.4).
 */
import { createTestDb } from '@/test-utils/node-db';
import type { ServiceInput } from '@/domain/service';
import { proposePlans, STANDARD_PLANS } from '@/domain/standard-plans';
import type { VehicleInput } from '@/domain/vehicle';

import { prepareDatabase, runMigrations, type Db } from '../database';
import {
  createDeadline,
  deleteDeadline,
  getDeadline,
  getNextOpenDeadline,
  listDeadlineHistory,
  listOpenDeadlines,
  markDeadlineDone,
  recordPastDone,
  updatePayment,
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
import { addStandardPlansToVehicle, createVehicle, deleteVehicle, getDeletionSummary, updateVehicleAndInitialKm } from '../vehicles';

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

/** I piani proposti per un'auto a benzina e GPL, distribuzione non indicata (§5.5). */
const GPL_KEYS = proposePlans('benzina_gpl', { timingDrive: null, hasAdblue: false }).map((p) => p.key);

async function withTemplate(db: Db): Promise<string> {
  return createVehicle(db, VEHICLE, { initialKm: 193_000, today: '2026-12-07', planKeys: GPL_KEYS });
}

describe('migrazione dalla versione 2 alla 3', () => {
  it('conserva veicoli, interventi e foto; i piani proposti si creano dopo con il pulsante', async () => {
    const db = createTestDb();
    await db.execAsync('PRAGMA foreign_keys = ON');
    await runMigrations(db, MIGRATIONS.slice(0, 2));
    await db.execAsync(`
      INSERT INTO vehicles (id, name, make, model, year, fuel_type, plate, registration_date, template_key, archived, notes, created_at, updated_at)
      VALUES ('v1', 'Punto', 'Fiat', 'Grande Punto', 2011, 'benzina_gpl', NULL, '2011-03-15', 'fiat-grande-punto-14-8v-gpl', 0, NULL, 'x', 'x');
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

    // Fino all'ultima versione, poi il pulsante "Crea i piani proposti" della scheda Scadenze.
    await runMigrations(db);
    expect(await addStandardPlansToVehicle(db, 'v1', GPL_KEYS, '2026-12-07')).toBe(GPL_KEYS.length);
    expect(await listPlans(db, 'v1')).toHaveLength(GPL_KEYS.length);
    expect(await listOpenDeadlines(db, 'v1')).toHaveLength(4);
    // Le scadenze non si duplicano.
    await addStandardPlansToVehicle(db, 'v1', [], '2026-12-07');
    expect(await listOpenDeadlines(db, 'v1')).toHaveLength(4);

    // Dopo «Modifica auto» solo i piani: il bollo eliminato apposta non torna.
    await db.runAsync("DELETE FROM admin_deadlines WHERE vehicle_id = 'v1' AND type = 'bollo'");
    await addStandardPlansToVehicle(db, 'v1', [], '2026-12-07', { withDeadlines: false });
    expect((await listOpenDeadlines(db, 'v1')).map((d) => d.type)).not.toContain('bollo');
  });
});

describe('piani proposti in base all’alimentazione (§5.5)', () => {
  it('benzina e GPL: piani da completare con il loro posto nel tagliando, e le 4 scadenze', async () => {
    const db = await freshDb();
    const id = await withTemplate(db);
    const plans = await listPlans(db, id);
    expect(plans.map((p) => p.templateItemKey)).toEqual(GPL_KEYS);
    expect(GPL_KEYS).toEqual(expect.arrayContaining(['tagliando', 'olio', 'candele', 'filtro-gpl', 'valvole', 'distribuzione']));
    expect(GPL_KEYS).not.toEqual(expect.arrayContaining(['fap']));
    expect(plans.every((p) => p.baselineDate === null && p.active)).toBe(true);
    for (const plan of plans) {
      expect(plan.serviceSlot).toBe(STANDARD_PLANS.find((s) => s.key === plan.templateItemKey)!.slot);
    }

    const deadlines = await listOpenDeadlines(db, id);
    expect(deadlines.map((d) => d.type).sort()).toEqual(['assicurazione', 'bollo', 'revisione', 'serbatoio_gpl']);
    const revision = deadlines.find((d) => d.type === 'revisione');
    expect(revision).toMatchObject({ dueDate: '2027-03-31', isEstimated: true, recurrenceMonths: 24 });
    expect(deadlines.find((d) => d.type === 'serbatoio_gpl')).toMatchObject({ dueDate: null, recurrenceMonths: 120 });
    expect(await getDeletionSummary(db, id)).toMatchObject({ plans: GPL_KEYS.length, deadlines: 4 });
  });

  it('diesel con catena e AdBlue: FAP, candelette e AdBlue, niente cinghia né serbatoio GPL', async () => {
    const db = await freshDb();
    const keys = proposePlans('diesel', { timingDrive: 'catena', hasAdblue: true }).map((p) => p.key);
    const id = await createVehicle(
      db,
      { ...VEHICLE, fuelType: 'diesel', timingDrive: 'catena', hasAdblue: true },
      { initialKm: 60_000, today: '2026-12-08', planKeys: keys },
    );
    const plans = (await listPlans(db, id)).map((p) => p.templateItemKey);
    expect(plans).toEqual(expect.arrayContaining(['fap', 'candelette', 'adblue', 'filtro-gasolio']));
    expect(plans).not.toEqual(expect.arrayContaining(['distribuzione']));
    expect(plans).not.toEqual(expect.arrayContaining(['candele']));
    const deadlines = await listOpenDeadlines(db, id);
    expect(deadlines.map((d) => d.type).sort()).toEqual(['assicurazione', 'bollo', 'revisione']);
  });

  it('crea solo i piani spuntati, ma sempre le scadenze', async () => {
    const db = await freshDb();
    const id = await createVehicle(db, VEHICLE, { initialKm: 193_000, today: '2026-12-07', planKeys: ['olio'] });
    expect((await listPlans(db, id)).map((p) => p.templateItemKey)).toEqual(['olio']);
    expect(await listOpenDeadlines(db, id)).toHaveLength(4);
  });

  it('senza immatricolazione la revisione è da completare; aggiungendola diventa stimata', async () => {
    const db = await freshDb();
    const id = await createVehicle(
      db,
      { ...VEHICLE, registrationDate: null },
      { initialKm: 193_000, today: '2026-12-07', planKeys: GPL_KEYS },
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

  it('senza piani proposti non crea niente', async () => {
    const db = await freshDb();
    const id = await createVehicle(db, VEHICLE, { initialKm: 193_000, today: '2026-12-07', planKeys: null });
    expect(await listPlans(db, id)).toEqual([]);
    expect(await listOpenDeadlines(db, id)).toEqual([]);
  });
});

describe('piani e interventi collegati (§7.3)', () => {
  it('l’intervento collegato diventa la base; eliminandolo il piano torna alla base precedente', async () => {
    const db = await freshDb();
    const vehicleId = await createVehicle(db, VEHICLE, { initialKm: 193_000, today: '2026-11-20', planKeys: null });
    const planId = await createPlan(db, vehicleId, {
      name: 'Olio',
      category: 'olio_filtri',
      intervalKm: 30_000,
      intervalMonths: 24,
      baselineDate: '2025-03-15',
      baselineKm: 182_000,
      notes: null,
      serviceSlot: 'parte',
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
    const a = await createVehicle(db, VEHICLE, { initialKm: 193_000, today: '2026-11-20', planKeys: null });
    const b = await createVehicle(db, { ...VEHICLE, name: 'Altra' }, { initialKm: 50_000, today: '2026-11-20', planKeys: null });
    const planB = await createPlan(db, b, {
      name: 'Olio',
      category: 'olio_filtri',
      intervalKm: 30_000,
      intervalMonths: null,
      baselineDate: null,
      baselineKm: null,
      notes: null,
      serviceSlot: 'parte',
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

    const b = await createVehicle(db, { ...VEHICLE, name: 'Altra' }, { initialKm: 50_000, today: '2026-12-07', planKeys: null });
    expect(await copyPlans(db, a, b, [plans[0].id, plans[1].id])).toBe(2);
    const copied = await listPlans(db, b);
    expect(copied.map((p) => p.name)).toEqual([plans[0].name, plans[1].name]);
    expect(copied.every((p) => p.active && p.baselineDate === null && p.lastService === null)).toBe(true);

    await deletePlan(db, plans[1].id);
    expect(await listServicePlans(db, saved.id)).toEqual([]);
    expect(await listPlans(db, a)).toHaveLength(GPL_KEYS.length - 1);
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
    ).rejects.toThrow('C\'è già una scadenza «Bollo» aperta');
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

  it('«Modifica» dello Storico corregge data e importo; la prossima si sposta solo se richiesto', async () => {
    const db = await freshDb();
    const vehicleId = await withTemplate(db);
    const revision = (await listOpenDeadlines(db, vehicleId)).find((d) => d.type === 'revisione')!;
    const nextId = await markDeadlineDone(db, revision.id, { doneDate: '2026-12-01', amountCents: 7_900, nextDueDate: '2028-12-31' });
    expect((await getNextOpenDeadline(db, revision.id))?.id).toBe(nextId);

    await updatePayment(db, revision.id, { doneDate: '2026-11-20', amountCents: 8_500 });
    expect(await getDeadline(db, revision.id)).toMatchObject({ status: 'fatta', doneDate: '2026-11-20', amountCents: 8_500 });
    expect(await getDeadline(db, nextId!)).toMatchObject({ status: 'aperta', dueDate: '2028-12-31' });

    // Importo svuotato e prossima spostata («Sì, spostala»).
    await updatePayment(db, revision.id, { doneDate: '2026-10-05', amountCents: null }, { id: nextId!, dueDate: '2028-10-31' });
    expect(await getDeadline(db, revision.id)).toMatchObject({ doneDate: '2026-10-05', amountCents: null });
    expect(await getDeadline(db, nextId!)).toMatchObject({ status: 'aperta', dueDate: '2028-10-31', isEstimated: false });
  });

  it('«Modifica» dello Storico rifiuta una scadenza ancora aperta o eliminata', async () => {
    const db = await freshDb();
    const vehicleId = await withTemplate(db);
    const bollo = (await listOpenDeadlines(db, vehicleId)).find((d) => d.type === 'bollo')!;
    await expect(updatePayment(db, bollo.id, { doneDate: '2026-12-01', amountCents: 100 })).rejects.toThrow('non esiste più');
    expect(await getDeadline(db, bollo.id)).toMatchObject({ status: 'aperta', doneDate: null, amountCents: null });
    await expect(updatePayment(db, 'nessuno', { doneDate: '2026-12-01', amountCents: 100 })).rejects.toThrow('non esiste più');
    expect(await getNextOpenDeadline(db, bollo.id)).toBeNull();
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
    const vehicleId = await createVehicle(db, VEHICLE, { initialKm: 193_000, today: '2026-11-20', planKeys: null });
    const manualId = await addManualReading(db, vehicleId, { date: '2026-12-07', km: 193_400 });
    const initial = (await listReadings(db, vehicleId)).find((r) => r.source === 'iniziale')!;
    await deleteManualReading(db, initial.id);
    await deleteManualReading(db, manualId);
    expect((await listReadings(db, vehicleId)).map((r) => r.source)).toEqual(['iniziale']);
  });
});
