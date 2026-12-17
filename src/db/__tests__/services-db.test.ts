/**
 * Test degli interventi nel database: lettura dei km collegata, controllo dei km,
 * foto (massimo 10), eliminazioni a cascata (SPEC.md §5.3, §7.1, §11).
 */
import { createTestDb } from '@/test-utils/node-db';
import type { ServiceInput } from '@/domain/service';
import type { VehicleInput } from '@/domain/vehicle';

import { prepareDatabase, type Db } from '../database';
import { getCurrentKm, listReadings } from '../odometer';
import { listPlans } from '../plans';
import {
  checkServiceKm,
  deleteServiceRecord,
  getDataStats,
  listAttachments,
  listServiceRecords,
  listWorkshops,
  saveServiceRecord,
  type NewAttachment,
} from '../services';
import { createVehicle, deleteVehicle, getDeletionSummary } from '../vehicles';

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
  registrationDate: null,
  notes: null,
};

const SERVICE: ServiceInput = {
  date: '2026-12-01',
  km: 193500,
  category: 'tagliando',
  title: 'Tagliando',
  workshop: 'Officina Rossi',
  costCents: 28000,
  notes: null,
};

function photo(n: number): NewAttachment {
  return { fileName: `foto-${n}.jpg`, width: 2000, height: 1500, sizeBytes: 400_000 };
}

async function setup(): Promise<{ db: Db; vehicleId: string }> {
  const db = createTestDb();
  await prepareDatabase(db);
  // Lettura iniziale: 193.000 km il 20/11/2026
  const vehicleId = await createVehicle(db, VEHICLE, { initialKm: 193000, today: '2026-11-20', planKeys: null });
  return { db, vehicleId };
}

describe('interventi', () => {
  it('salvare un intervento crea la lettura dei km collegata e aggiorna i km attuali', async () => {
    const { db, vehicleId } = await setup();
    const { id } = await saveServiceRecord(db, { id: null, vehicleId, input: SERVICE, addPhotos: [], planIds: [], removeAttachmentIds: [] });
    expect(await getCurrentKm(db, vehicleId)).toEqual({ km: 193500, date: '2026-12-01' });
    const linked = (await listReadings(db, vehicleId)).filter((r) => r.source === 'intervento');
    expect(linked).toEqual([expect.objectContaining({ sourceId: id, km: 193500, date: '2026-12-01' })]);
  });

  it('modificare un intervento aggiorna la stessa lettura, senza duplicarla', async () => {
    const { db, vehicleId } = await setup();
    const { id } = await saveServiceRecord(db, { id: null, vehicleId, input: SERVICE, addPhotos: [], planIds: [], removeAttachmentIds: [] });
    await saveServiceRecord(db, { id, vehicleId, input: { ...SERVICE, km: 193700 }, addPhotos: [], planIds: [], removeAttachmentIds: [] });
    const linked = (await listReadings(db, vehicleId)).filter((r) => r.source === 'intervento');
    expect(linked).toHaveLength(1);
    expect(linked[0].km).toBe(193700);
  });

  it('elenca dal più recente con il numero di foto', async () => {
    const { db, vehicleId } = await setup();
    await saveServiceRecord(db, {
      id: null,
      vehicleId,
      input: { ...SERVICE, date: '2025-06-10', km: 186000, category: 'gomme', title: 'Gomme' },
      addPhotos: [photo(1), photo(2)],
      planIds: [], removeAttachmentIds: [],
    });
    await saveServiceRecord(db, { id: null, vehicleId, input: SERVICE, addPhotos: [], planIds: [], removeAttachmentIds: [] });
    const list = await listServiceRecords(db, vehicleId);
    expect(list.map((s) => [s.date, s.photoCount])).toEqual([
      ['2026-12-01', 0],
      ['2025-06-10', 2],
    ]);
  });
});

describe('«Ricordamelo di nuovo»', () => {
  const REMINDER = {
    name: 'Filtro abitacolo',
    category: 'altro' as const,
    intervalKm: null,
    intervalMonths: 12,
    baselineDate: null,
    baselineKm: null,
    serviceSlot: 'parte' as const,
    notes: null,
  };

  it('crea la scadenza insieme all\'intervento e la fa partire da lì', async () => {
    const { db, vehicleId } = await setup();
    const before = (await listPlans(db, vehicleId)).length;
    const { id } = await saveServiceRecord(db, {
      id: null,
      vehicleId,
      input: { ...SERVICE, category: 'altro', title: 'Filtro abitacolo' },
      addPhotos: [],
      planIds: [],
      removeAttachmentIds: [],
      newPlans: [REMINDER],
    });
    const plans = await listPlans(db, vehicleId);
    expect(plans).toHaveLength(before + 1);
    const created = plans.find((p) => p.name === 'Filtro abitacolo');
    expect(created).toMatchObject({ active: true, intervalMonths: 12, intervalKm: null, serviceSlot: 'parte' });
    expect(created?.lastService).toMatchObject({ id, date: '2026-12-01', km: 193500 });
  });

  it('se l\'intervento non si salva, la scadenza non viene creata', async () => {
    const { db, vehicleId } = await setup();
    const before = (await listPlans(db, vehicleId)).length;
    const tooMany = Array.from({ length: 11 }, (_, i) => photo(i));
    await expect(
      saveServiceRecord(db, { id: null, vehicleId, input: SERVICE, addPhotos: tooMany, planIds: [], removeAttachmentIds: [], newPlans: [REMINDER] }),
    ).rejects.toThrow();
    expect(await listPlans(db, vehicleId)).toHaveLength(before);
  });
});

describe('controllo dei km degli interventi', () => {
  it('un intervento passato con meno km della lettura iniziale è ammesso', async () => {
    const { db, vehicleId } = await setup();
    const check = await checkServiceKm(db, vehicleId, { date: '2025-06-10', km: 186000 }, null, '2026-12-07');
    expect(check).toMatchObject({ ok: true });
  });

  it('un intervento successivo con meno km viene rifiutato (CA-20)', async () => {
    const { db, vehicleId } = await setup();
    const check = await checkServiceKm(db, vehicleId, { date: '2026-12-01', km: 190000 }, null, '2026-12-07');
    expect(check).toMatchObject({ ok: false, reason: 'troppo-bassa' });
  });

  it('in modifica la lettura dello stesso intervento non entra nel confronto', async () => {
    const { db, vehicleId } = await setup();
    const { id } = await saveServiceRecord(db, { id: null, vehicleId, input: SERVICE, addPhotos: [], planIds: [], removeAttachmentIds: [] });
    // Correggere 193.500 in 193.100 nello stesso giorno: ammesso, perché il 193.500 è proprio questo intervento.
    const check = await checkServiceKm(db, vehicleId, { date: '2026-12-01', km: 193100 }, id, '2026-12-07');
    expect(check).toMatchObject({ ok: true });
  });

  it('chiede conferma per un salto sospetto', async () => {
    const { db, vehicleId } = await setup();
    const check = await checkServiceKm(db, vehicleId, { date: '2026-11-21', km: 293000 }, null, '2026-12-07');
    expect(check).toMatchObject({ ok: true, suspicious: expect.objectContaining({ kmPerDay: 100000 }) });
  });
});

describe('foto degli interventi', () => {
  it('aggiunge e toglie foto; restituisce i file da cancellare', async () => {
    const { db, vehicleId } = await setup();
    const { id } = await saveServiceRecord(db, {
      id: null,
      vehicleId,
      input: SERVICE,
      addPhotos: [photo(1), photo(2)],
      planIds: [], removeAttachmentIds: [],
    });
    const [first] = await listAttachments(db, id);
    const result = await saveServiceRecord(db, {
      id,
      vehicleId,
      input: SERVICE,
      addPhotos: [photo(3)],
      planIds: [], removeAttachmentIds: [first.id],
    });
    expect(result.removedFileNames).toEqual(['foto-1.jpg']);
    expect((await listAttachments(db, id)).map((a) => [a.fileName, a.position])).toEqual([
      ['foto-2.jpg', 1],
      ['foto-3.jpg', 2],
    ]);
  });

  it('oltre 10 foto il salvataggio è rifiutato e nulla cambia', async () => {
    const { db, vehicleId } = await setup();
    const many = Array.from({ length: 10 }, (_, i) => photo(i));
    const { id } = await saveServiceRecord(db, { id: null, vehicleId, input: SERVICE, addPhotos: many, planIds: [], removeAttachmentIds: [] });
    await expect(
      saveServiceRecord(db, { id, vehicleId, input: { ...SERVICE, title: 'Cambiato' }, addPhotos: [photo(99)], planIds: [], removeAttachmentIds: [] }),
    ).rejects.toThrow(/10 foto/);
    expect(await listAttachments(db, id)).toHaveLength(10);
    expect((await listServiceRecords(db, vehicleId))[0].title).toBe('Tagliando');
  });
});

describe('eliminazioni', () => {
  it('eliminare un intervento cancella foto e lettura dei km; i km tornano quelli di prima', async () => {
    const { db, vehicleId } = await setup();
    const { id } = await saveServiceRecord(db, { id: null, vehicleId, input: SERVICE, addPhotos: [photo(1)], planIds: [], removeAttachmentIds: [] });
    expect(await deleteServiceRecord(db, id)).toEqual(['foto-1.jpg']);
    expect(await getCurrentKm(db, vehicleId)).toEqual({ km: 193000, date: '2026-11-20' });
    expect(await getDataStats(db)).toMatchObject({ services: 0, photos: 0 });
  });

  it('eliminare un veicolo conta e cancella interventi e foto, e restituisce i file', async () => {
    const { db, vehicleId } = await setup();
    await saveServiceRecord(db, { id: null, vehicleId, input: SERVICE, addPhotos: [photo(1), photo(2)], planIds: [], removeAttachmentIds: [] });
    expect(await getDeletionSummary(db, vehicleId)).toEqual({ readings: 2, services: 1, photos: 2, plans: 0, deadlines: 0, fuel: 0 });
    expect((await deleteVehicle(db, vehicleId)).sort()).toEqual(['foto-1.jpg', 'foto-2.jpg']);
    expect(await getDataStats(db)).toEqual({ vehicles: 0, services: 0, photos: 0, photoBytes: 0, plans: 0, deadlines: 0, fuel: 0 });
  });
});

describe('officine', () => {
  it('elenca le officine usate, una volta sola, dalla più recente', async () => {
    const { db, vehicleId } = await setup();
    const save = (date: string, workshop: string | null) =>
      saveServiceRecord(db, { id: null, vehicleId, input: { ...SERVICE, date, km: 193000, workshop }, addPhotos: [], planIds: [], removeAttachmentIds: [] });
    await save('2026-11-21', 'Gommista Bianchi');
    await save('2026-11-22', 'Officina Rossi');
    await save('2026-11-23', 'officina rossi');
    await save('2026-11-24', null);
    const workshops = await listWorkshops(db);
    expect(workshops).toHaveLength(2);
    expect(workshops[0].toLowerCase()).toBe('officina rossi');
    expect(workshops[1]).toBe('Gommista Bianchi');
  });
});
