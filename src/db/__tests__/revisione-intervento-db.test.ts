/**
 * Revisione e collaudo del serbatoio GPL registrati come intervento (21/12/2026, P82): l'intervento
 * chiude la scadenza, e «Segna come fatta» crea l'intervento; il costo conta una volta sola.
 */
import { createTestDb } from '@/test-utils/node-db';
import { yearCosts } from '@/domain/costs';
import type { ServiceInput } from '@/domain/service';
import type { VehicleInput } from '@/domain/vehicle';

import { listCostEntries } from '../costs';
import { prepareDatabase, type Db } from '../database';
import { createDeadline, getDeadline, listOpenDeadlines, markDeadlineDone } from '../deadlines';
import { listReadings } from '../odometer';
import { markDoneWithService, saveServiceRecord } from '../services';
import { createVehicle } from '../vehicles';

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

const REVISIONE: ServiceInput = {
  date: '2026-03-12',
  km: 190_000,
  category: 'revisione' as ServiceInput['category'],
  title: 'Revisione',
  workshop: null,
  costCents: 7_900,
  notes: null,
};

async function setup(): Promise<{ db: Db; punto: string; revisione: string }> {
  const db = createTestDb();
  await prepareDatabase(db);
  const punto = await createVehicle(db, VEHICLE, { initialKm: 180_000, today: '2025-01-01', planKeys: null });
  let open = (await listOpenDeadlines(db, punto)).find((d) => d.type === 'revisione');
  const revisione =
    open?.id ??
    (await createDeadline(db, punto, {
      type: 'revisione', title: null, dueDate: '2026-03-31', recurrenceMonths: 24, isEstimated: false, notes: null,
    }));
  open = (await listOpenDeadlines(db, punto)).find((d) => d.type === 'revisione');
  expect(open?.id).toBe(revisione);
  return { db, punto, revisione };
}

const openOf = async (db: Db, vehicleId: string, type: string) => (await listOpenDeadlines(db, vehicleId)).find((d) => d.type === type);

describe('intervento «Revisione»', () => {
  it('chiude la revisione aperta alla data dell\'intervento, senza importo, e prepara la prossima', async () => {
    const { db, punto, revisione } = await setup();
    await saveServiceRecord(db, {
      id: null, vehicleId: punto, input: REVISIONE, addPhotos: [], planIds: [], removeAttachmentIds: [], closeDeadlineTypes: ['revisione'],
    });
    const done = await getDeadline(db, revisione);
    expect(done).toMatchObject({ status: 'fatta', doneDate: '2026-03-12', amountCents: null });
    expect((await openOf(db, punto, 'revisione'))?.dueDate).toBe('2028-03-31');

    const costs = yearCosts(await listCostEntries(db, punto), 2026);
    expect(costs.categories.find((c) => c.category === 'revisione')?.cents).toBe(7_900);
    expect(costs.totalCents).toBe(7_900);
  });

  it('con una data prima dell\'ultima revisione fatta non chiude niente (revisione vecchia, solo storico)', async () => {
    const { db, punto, revisione } = await setup();
    await markDeadlineDone(db, revisione, { doneDate: '2026-03-12', amountCents: null, nextDueDate: '2028-03-31' });
    const next = await openOf(db, punto, 'revisione');
    await saveServiceRecord(db, {
      id: null, vehicleId: punto, input: { ...REVISIONE, date: '2024-03-10', km: 170_000 }, addPhotos: [], planIds: [], removeAttachmentIds: [],
      closeDeadlineTypes: ['revisione'],
    });
    expect(await openOf(db, punto, 'revisione')).toEqual(next);
  });

  it('senza la spunta (Modifica o altri lavori) la scadenza resta aperta', async () => {
    const { db, punto, revisione } = await setup();
    await saveServiceRecord(db, { id: null, vehicleId: punto, input: REVISIONE, addPhotos: [], planIds: [], removeAttachmentIds: [] });
    expect((await getDeadline(db, revisione))?.status).toBe('aperta');
  });
});

describe('«Segna come fatta» della revisione', () => {
  it('crea l\'intervento con km e costo, la lettura dei km, e il costo conta una volta sola', async () => {
    const { db, punto, revisione } = await setup();
    const nextId = await markDoneWithService(
      db,
      { id: revisione, vehicleId: punto, type: 'revisione' },
      { doneDate: '2026-03-12', km: 190_500, costCents: 7_900, nextDueDate: '2028-03-31' },
    );
    expect(nextId).not.toBeNull();
    expect(await getDeadline(db, revisione)).toMatchObject({ status: 'fatta', doneDate: '2026-03-12', amountCents: null });
    expect((await openOf(db, punto, 'revisione'))?.dueDate).toBe('2028-03-31');

    const services = await db.getAllAsync<{ category: string; title: string; km: number; cost_cents: number }>(
      'SELECT category, title, km, cost_cents FROM service_records WHERE vehicle_id = ?',
      [punto],
    );
    expect(services).toEqual([{ category: 'revisione', title: 'Revisione', km: 190_500, cost_cents: 7_900 }]);
    expect((await listReadings(db, punto)).some((r) => r.source === 'intervento' && r.km === 190_500 && r.date === '2026-03-12')).toBe(true);

    const costs = yearCosts(await listCostEntries(db, punto), 2026);
    expect(costs.totalCents).toBe(7_900);
    expect(costs.categories.map((c) => c.category)).toEqual(['revisione']);
  });

  it('senza importo crea comunque l\'intervento, a costo zero', async () => {
    const { db, punto, revisione } = await setup();
    await markDoneWithService(
      db,
      { id: revisione, vehicleId: punto, type: 'revisione' },
      { doneDate: '2026-03-12', km: 190_500, costCents: null, nextDueDate: '2028-03-31' },
    );
    const n = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM service_records WHERE vehicle_id = ?', [punto]);
    expect(n?.n).toBe(1);
    expect(yearCosts(await listCostEntries(db, punto), 2026).totalCents).toBe(0);
  });

  it('il collaudo del serbatoio GPL crea «Collaudo serbatoio GPL» e il costo va in Impianto GPL', async () => {
    const { db, punto } = await setup();
    const tank =
      (await openOf(db, punto, 'serbatoio_gpl'))?.id ??
      (await createDeadline(db, punto, {
        type: 'serbatoio_gpl', title: null, dueDate: '2026-05-01', recurrenceMonths: 120, isEstimated: false, notes: null,
      }));
    await markDoneWithService(
      db,
      { id: tank, vehicleId: punto, type: 'serbatoio_gpl' },
      { doneDate: '2026-04-20', km: 191_000, costCents: 15_000, nextDueDate: '2036-04-20' },
    );
    const row = await db.getFirstAsync<{ category: string; title: string }>(
      'SELECT category, title FROM service_records WHERE vehicle_id = ?',
      [punto],
    );
    expect(row).toEqual({ category: 'serbatoio_gpl', title: 'Collaudo serbatoio GPL' });
    const costs = yearCosts(await listCostEntries(db, punto), 2026);
    expect(costs.categories.find((c) => c.category === 'impianto_gpl')?.cents).toBe(15_000);
    expect(costs.totalCents).toBe(15_000);
  });

  it('se la scadenza non è più aperta non crea l\'intervento', async () => {
    const { db, punto, revisione } = await setup();
    await markDeadlineDone(db, revisione, { doneDate: '2026-03-12', amountCents: null, nextDueDate: '2028-03-31' });
    await expect(
      markDoneWithService(
        db,
        { id: revisione, vehicleId: punto, type: 'revisione' },
        { doneDate: '2026-03-12', km: 190_500, costCents: 7_900, nextDueDate: '2028-03-31' },
      ),
    ).rejects.toThrow('Questa scadenza non è più aperta.');
    const n = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM service_records WHERE vehicle_id = ?', [punto]);
    expect(n?.n).toBe(0);
  });
});
