/** «Spesa prevista» (P91) dai dati veri del database: prezzi, date e carburante di un'auto. */
import { createTestDb } from '@/test-utils/node-db';
import { buildForecast } from '@/domain/forecast';
import type { PlanInput } from '@/domain/plan';
import type { ServiceInput } from '@/domain/service';
import type { VehicleInput } from '@/domain/vehicle';

import { prepareDatabase, type Db } from '../database';
import { createDeadline, listOpenDeadlines, markDeadlineDone } from '../deadlines';
import { loadForecastData } from '../forecast';
import { saveFuelEntry } from '../fuel';
import { listPlans } from '../plans';
import { markDoneWithService, saveServiceRecord } from '../services';
import { createVehicle } from '../vehicles';

jest.mock('../ids', () => {
  let counter = 0;
  return { newId: () => `id-${++counter}` };
});

const TODAY = '2026-12-26';

const VEHICLE: VehicleInput = {
  name: 'Prova', make: 'Fiat', model: 'Prova', year: 2018, fuelType: 'benzina', timingDrive: null,
  hasAdblue: false, plate: null, registrationDate: null, notes: null,
};
const SERVICE: ServiceInput = {
  date: '2026-06-20', km: 60_000, category: 'tagliando', title: 'Tagliando', workshop: null, costCents: 28_000, notes: null,
};
const PLAN: PlanInput = {
  name: 'Tagliando', category: 'tagliando', intervalKm: null, intervalMonths: 12, baselineDate: null, baselineKm: null,
  serviceSlot: 'tagliando', notes: null,
};

async function setup(): Promise<{ db: Db; id: string }> {
  const db = createTestDb();
  await prepareDatabase(db);
  return { db, id: await createVehicle(db, VEHICLE, { initialKm: 50_000, today: '2025-01-01', planKeys: null }) };
}

const save = (db: Db, vehicleId: string, input: Partial<ServiceInput>, planIds: string[] = [], newPlans: PlanInput[] = []) =>
  saveServiceRecord(db, {
    id: null, vehicleId, input: { ...SERVICE, ...input }, addPhotos: [], removeAttachmentIds: [], planIds, newPlans,
  });

const deadline = async (db: Db, vehicleId: string, type: 'bollo' | 'revisione', dueDate: string, recurrenceMonths: number) => {
  const open = (await listOpenDeadlines(db, vehicleId)).find((d) => d.type === type);
  if (open) await db.runAsync('UPDATE admin_deadlines SET due_date = ? WHERE id = ?', [dueDate, open.id]);
  return open?.id ?? createDeadline(db, vehicleId, { type, title: null, dueDate, recurrenceMonths, isEstimated: false, notes: null });
};

describe('spesa prevista dal database', () => {
  it('tagliando, bollo, revisione fatta come intervento e carburante', async () => {
    const { db, id } = await setup();
    await save(db, id, {}, [], [PLAN]);
    const bollo = await deadline(db, id, 'bollo', '2026-01-31', 12);
    await markDeadlineDone(db, bollo, { doneDate: '2026-01-20', amountCents: 15_000, nextDueDate: '2027-01-31' });
    const revisione = await deadline(db, id, 'revisione', '2025-03-31', 24);
    await markDoneWithService(db, { id: revisione, vehicleId: id, type: 'revisione' }, {
      doneDate: '2025-03-10', km: 52_000, costCents: 7_900, nextDueDate: '2027-03-31',
    });
    await saveFuelEntry(db, {
      id: null, vehicleId: id,
      input: { date: '2026-03-01', km: 58_000, fuel: 'benzina', litersCl: 3000, totalCents: 30_000, isFull: true, missedPrevious: false, station: null, notes: null },
    });

    const data = await loadForecastData(db, id, TODAY);
    const f = buildForecast([data], 'mesi12', TODAY);
    expect(f.items.map((i) => [i.source.title, i.date, i.source.cents])).toEqual([
      ['Bollo', '2027-01-31', 15_000],
      ['Revisione', '2027-03-31', 7_900],
      ['Tagliando', '2027-06-20', 28_000],
    ]);
    expect(f.fuelCents).toBe(36_500);
    expect(f.totalCents).toBe(15_000 + 7_900 + 28_000 + 36_500);
  });

  it('senza prezzi le voci si elencano come non note, e quelle senza data si contano a parte', async () => {
    const { db, id } = await setup();
    await save(db, id, { costCents: null }, [], [PLAN]);
    const data = await loadForecastData(db, id, TODAY);
    const f = buildForecast([data], 'mesi12', TODAY);
    expect(f.items.map((i) => [i.source.title, i.source.cents])).toEqual([['Tagliando', null]]);
    expect(f).toMatchObject({ totalCents: 0, fuelCents: null, unknownCount: 2 });
    const open = (await listOpenDeadlines(db, id)).filter((d) => d.dueDate === null).length;
    expect(data.undated).toMatchObject({ plans: 0, deadlines: open });
    expect(data.undated.names).toHaveLength(open);
  });

  it('le auto «Altro» non hanno il registro dei rifornimenti (P103)', async () => {
    const { db, id } = await setup();
    expect((await loadForecastData(db, id, TODAY)).noFuelLog).toBe(false);
    await db.runAsync("UPDATE vehicles SET fuel_type = 'altro' WHERE id = ?", [id]);
    const data = await loadForecastData(db, id, TODAY);
    expect(data.noFuelLog).toBe(true);
    expect(buildForecast([data], 'mesi12', TODAY).fuelUnknown).toEqual([]);
  });

  it('un\'auto passata ad «Altro» non prevede il carburante dei vecchi rifornimenti', async () => {
    const { db, id } = await setup();
    await saveFuelEntry(db, {
      id: null, vehicleId: id,
      input: { date: '2026-03-01', km: 58_000, fuel: 'benzina', litersCl: 3000, totalCents: 30_000, isFull: true, missedPrevious: false, station: null, notes: null },
    });
    expect(buildForecast([await loadForecastData(db, id, TODAY)], 'mesi12', TODAY).fuelCents).not.toBeNull();
    await db.runAsync("UPDATE vehicles SET fuel_type = 'altro' WHERE id = ?", [id]);
    expect(buildForecast([await loadForecastData(db, id, TODAY)], 'mesi12', TODAY).fuelCents).toBeNull();
  });

  it('un pezzo del tagliando messo in pausa non cambia il prezzo del tagliando', async () => {
    const { db, id } = await setup();
    await save(db, id, {}, [], [PLAN, { ...PLAN, name: 'Olio motore', serviceSlot: 'ogni' }]);
    const olio = (await listPlans(db, id)).find((p) => p.name === 'Olio motore');
    await db.runAsync('UPDATE maintenance_plans SET active = 0 WHERE id = ?', [olio?.id ?? '']);
    const { sources } = await loadForecastData(db, id, TODAY);
    expect(sources.map((s) => [s.title, s.cents])).toEqual([['Tagliando', 28_000]]);
  });
});
