/** Dati del report PDF letti dal database (v1.1, SPEC.md §9.5). */
import type { VehicleInput } from '@/domain/vehicle';
import { buildReportHtml } from '@/domain/report';
import { createTestDb } from '@/test-utils/node-db';

import { prepareDatabase } from '../database';
import { createDeadline, markDeadlineDone } from '../deadlines';
import { saveFuelEntry } from '../fuel';
import { createPlan, setPlanActive } from '../plans';
import { loadReportData } from '../report';
import { saveServiceRecord } from '../services';
import { createVehicle, setVehicleArchived } from '../vehicles';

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
  plate: 'AB123CD',
  registrationDate: '2011-03-15',
  notes: null,
};

const TODAY = '2026-12-08';

async function setup() {
  const db = createTestDb();
  await prepareDatabase(db);
  const punto = await createVehicle(db, VEHICLE, { initialKm: 190_000, today: '2025-01-10', planKeys: null });
  const other = await createVehicle(db, { ...VEHICLE, name: 'Altra', plate: null }, {
    initialKm: 50_000,
    today: '2025-01-01',
    planKeys: null,
  });

  const oil = await createPlan(db, punto, {
    name: 'Olio motore',
    category: 'olio_filtri',
    intervalKm: 15_000,
    intervalMonths: 12,
    baselineDate: null,
    baselineKm: null,
    notes: null,
    serviceSlot: 'parte',
  });
  const belt = await createPlan(db, punto, {
    name: 'Cinghia',
    category: 'distribuzione',
    intervalKm: 120_000,
    intervalMonths: 60,
    baselineDate: '2020-01-01',
    baselineKm: 120_000,
    notes: null,
    serviceSlot: 'parte',
  });
  await setPlanActive(db, belt, false);

  const service = (vehicleId: string, date: string, km: number, title: string, costCents: number | null, planIds: string[] = []) =>
    saveServiceRecord(db, {
      id: null,
      vehicleId,
      input: { date, km, category: 'olio_filtri', title, workshop: null, costCents, notes: null },
      addPhotos: [],
      planIds,
      removeAttachmentIds: [],
    });
  await service(punto, '2025-05-01', 191_000, 'Primo', 5_000);
  await service(punto, '2026-06-20', 193_500, 'Tagliando', 12_000, [oil]);
  await service(other, '2026-07-01', 51_000, 'Di un altro veicolo', 99_900);

  const fill = (vehicleId: string, date: string, km: number, litersCl: number, totalCents: number) =>
    saveFuelEntry(db, {
      id: null,
      vehicleId,
      input: { date, km, fuel: 'gpl', litersCl, totalCents, isFull: true, missedPrevious: false, station: null, notes: null },
    });
  await fill(punto, '2026-11-01', 194_000, 3000, 2400);
  await fill(punto, '2026-12-01', 194_500, 4000, 3200);
  await fill(other, '2026-12-02', 52_000, 4000, 3200);

  const insurance = await createDeadline(db, punto, {
    type: 'assicurazione', title: null, dueDate: '2026-11-30', recurrenceMonths: 12, isEstimated: false, notes: null,
  });
  await markDeadlineDone(db, insurance, { doneDate: '2026-11-28', amountCents: 41_000, nextDueDate: '2027-11-30' });
  await createDeadline(db, punto, {
    type: 'bollo', title: null, dueDate: '2026-11-30', recurrenceMonths: 12, isEstimated: false, notes: null,
  });
  return { db, punto, other };
}

describe('report PDF: dati dal database', () => {
  it('solo i dati del veicolo scelto, calcolati a oggi', async () => {
    const { db, punto } = await setup();
    const data = await loadReportData(db, punto, TODAY);

    expect(data.today).toBe(TODAY);
    expect(data.vehicle).toMatchObject({ name: 'Punto', plate: 'AB123CD', fuelType: 'benzina_gpl', archived: false });
    expect(data.currentKm).toEqual({ km: 194_500, date: '2026-12-01' });

    // Interventi dal più recente, senza quelli dell'altro veicolo.
    expect(data.services.map((s) => s.title)).toEqual(['Tagliando', 'Primo']);

    // Piani: l'attivo con la base presa dall'intervento collegato, poi il disattivato.
    expect(data.plans.map((p) => [p.name, p.active, p.schedule?.status ?? null])).toEqual([
      ['Olio motore', true, 'ok'],
      ['Cinghia', false, null],
    ]);
    expect(data.plans[0].base).toMatchObject({ date: '2026-06-20', km: 193_500 });
    expect(data.plans[0].schedule).toMatchObject({ dueDate: '2027-06-20', dueKm: 208_500 });
    expect(data.plans[1].base).toMatchObject({ date: '2020-01-01', km: 120_000 });

    // Scadenze aperte per urgenza (il bollo è scaduto), poi lo storico.
    expect(data.deadlines.map((d) => [d.type, d.dueDate, d.schedule.status])).toEqual([
      ['bollo', '2026-11-30', 'scaduto'],
      ['assicurazione', '2027-11-30', 'ok'],
    ]);
    expect(data.payments).toEqual([{ type: 'assicurazione', title: null, doneDate: '2026-11-28', amountCents: 41_000 }]);

    // Rifornimenti: riepilogo di sempre, elenco dal più recente.
    expect(data.fuel).toMatchObject({ enabled: true, firstDate: '2026-11-01', lastDate: '2026-12-01' });
    expect(data.fuel.totals).toEqual([
      expect.objectContaining({ fuel: 'gpl', count: 2, litersCl: 7000, spentCents: 5600, consumption: { distanceKm: 500, litersCl: 4000 } }),
    ]);
    expect(data.fuel.entries.map((f) => f.date)).toEqual(['2026-12-01', '2026-11-01']);

    // Costi: solo gli anni con spese, dal più recente (interventi + rifornimenti + scadenze pagate).
    expect(data.costs.map((y) => [y.year, y.totalCents, y.count])).toEqual([
      [2026, 12_000 + 5600 + 41_000, 4],
      [2025, 5_000, 1],
    ]);

    const html = buildReportHtml(data, { includeFuelList: false });
    expect(html).not.toContain('Di un altro veicolo');
  });

  it('veicolo archiviato senza dati', async () => {
    const db = createTestDb();
    await prepareDatabase(db);
    const id = await createVehicle(db, { ...VEHICLE, fuelType: 'altro', plate: null }, {
      initialKm: 10_000,
      today: '2026-01-01',
      planKeys: null,
    });
    await setVehicleArchived(db, id, true);
    const data = await loadReportData(db, id, TODAY);
    expect(data.vehicle.archived).toBe(true);
    expect(data.services).toEqual([]);
    expect(data.plans).toEqual([]);
    expect(data.deadlines).toEqual([]);
    expect(data.payments).toEqual([]);
    expect(data.fuel).toEqual({ enabled: false, firstDate: null, lastDate: null, totals: [], entries: [] });
    expect(data.costs).toEqual([]);
  });

  it('veicolo che non c\'è più', async () => {
    const db = createTestDb();
    await prepareDatabase(db);
    await expect(loadReportData(db, 'nessuno', TODAY)).rejects.toThrow('Veicolo non trovato');
  });
});
