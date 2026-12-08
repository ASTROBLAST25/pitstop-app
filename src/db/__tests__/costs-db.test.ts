/**
 * Test delle spese lette dal database per il riepilogo dei costi (SPEC.md §7.7, P18, M-20).
 */
import { createTestDb } from '@/test-utils/node-db';
import { yearCosts } from '@/domain/costs';
import type { FuelInput } from '@/domain/fuel';
import type { ServiceInput } from '@/domain/service';
import type { VehicleInput } from '@/domain/vehicle';

import { listCostEntries } from '../costs';
import { prepareDatabase, type Db } from '../database';
import { createDeadline, getDeadline, markDeadlineDone, recordPastDone } from '../deadlines';
import { saveFuelEntry } from '../fuel';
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
  plate: null,
  registrationDate: null,
  notes: null,
};

const SERVICE: ServiceInput = {
  date: '2026-06-20',
  km: 190_000,
  category: 'tagliando',
  title: 'Tagliando',
  workshop: null,
  costCents: 28_000,
  notes: null,
};

const FUEL: FuelInput = {
  date: '2026-11-30',
  km: 192_000,
  fuel: 'gpl',
  litersCl: 3512,
  totalCents: 2_850,
  isFull: true,
  missedPrevious: false,
  station: null,
  notes: null,
};

async function setup(): Promise<{ db: Db; punto: string; vecchia: string }> {
  const db = createTestDb();
  await prepareDatabase(db);
  const punto = await createVehicle(db, VEHICLE, { initialKm: 180_000, today: '2025-01-01', planKeys: null });
  const vecchia = await createVehicle(db, { ...VEHICLE, name: 'Vecchia' }, { initialKm: 50_000, today: '2025-01-01', planKeys: null });
  return { db, punto, vecchia };
}

const service = (db: Db, vehicleId: string, input: Partial<ServiceInput>) =>
  saveServiceRecord(db, { id: null, vehicleId, input: { ...SERVICE, ...input }, addPhotos: [], planIds: [], removeAttachmentIds: [] });

describe('spese dal database', () => {
  it('interventi con costo, rifornimenti e scadenze pagate, con le loro categorie', async () => {
    const { db, punto } = await setup();
    await service(db, punto, {});
    await service(db, punto, { title: 'Controllo', costCents: null });
    await service(db, punto, { title: 'Garanzia', costCents: 0 });
    await saveFuelEntry(db, { id: null, vehicleId: punto, input: FUEL });

    // Assicurazione con scadenza nel 2027 ma pagata nel 2026: conta nel 2026 (P18).
    const insurance = await createDeadline(db, punto, {
      type: 'assicurazione', title: null, dueDate: '2027-01-05', recurrenceMonths: 12, isEstimated: false, notes: null,
    });
    await markDeadlineDone(db, insurance, { doneDate: '2026-12-20', amountCents: 41_000, nextDueDate: '2028-01-05' });

    // Serbatoio GPL → Impianto GPL; "altro" → Altro.
    const tank = await createDeadline(db, punto, {
      type: 'serbatoio_gpl', title: null, dueDate: '2026-09-30', recurrenceMonths: 120, isEstimated: false, notes: null,
    });
    await markDeadlineDone(db, tank, { doneDate: '2026-09-15', amountCents: 50_000, nextDueDate: null });
    const garage = await createDeadline(db, punto, {
      type: 'altro', title: 'Garage', dueDate: '2026-05-01', recurrenceMonths: null, isEstimated: false, notes: null,
    });
    await markDeadlineDone(db, garage, { doneDate: '2026-04-28', amountCents: 6_000, nextDueDate: null });

    // Bollo ancora aperto: non conta. Revisione fatta senza importo: non conta.
    await createDeadline(db, punto, { type: 'bollo', title: null, dueDate: '2026-12-31', recurrenceMonths: 12, isEstimated: false, notes: null });
    const revision = await createDeadline(db, punto, {
      type: 'revisione', title: null, dueDate: '2027-03-31', recurrenceMonths: 24, isEstimated: false, notes: null,
    });
    await recordPastDone(db, (await getDeadline(db, revision))!, '2025-03-12', '2027-03-31');

    const entries = await listCostEntries(db, punto);
    const view = entries
      .map((e) => [e.source, e.date, e.category, e.cents, e.label])
      .sort((a, b) => String(a[1]).localeCompare(String(b[1])));
    expect(view).toEqual([
      ['scadenza', '2026-04-28', 'altro', 6_000, 'Garage'],
      ['intervento', '2026-06-20', 'tagliando', 28_000, 'Tagliando'],
      ['scadenza', '2026-09-15', 'impianto_gpl', 50_000, 'Serbatoio GPL'],
      ['rifornimento', '2026-11-30', 'carburante', 2_850, 'GPL · 35,12 l'],
      ['scadenza', '2026-12-20', 'assicurazione', 41_000, 'Assicurazione'],
    ]);

    // M-20: il totale dell'anno è la somma manuale delle voci con importo.
    expect(yearCosts(entries, 2026).totalCents).toBe(6_000 + 28_000 + 50_000 + 2_850 + 41_000);
    expect(yearCosts(entries, 2027).totalCents).toBe(0);
  });

  it('"tutti i veicoli" comprende anche quelli archiviati; il singolo veicolo no', async () => {
    const { db, punto, vecchia } = await setup();
    await service(db, punto, { date: '2026-01-01', costCents: 10_000 });
    await service(db, vecchia, { date: '2025-12-31', km: 50_500, costCents: 20_000 });
    await setVehicleArchived(db, vecchia, true);

    const all = await listCostEntries(db, null);
    expect(all.map((e) => [e.vehicleId, e.date]).sort()).toEqual([
      [punto, '2026-01-01'],
      [vecchia, '2025-12-31'],
    ].sort());
    // Il confine dell'anno: 31/12/2025 nel 2025, 01/01/2026 nel 2026.
    expect(yearCosts(all, 2025).totalCents).toBe(20_000);
    expect(yearCosts(all, 2026).totalCents).toBe(10_000);

    const only = await listCostEntries(db, punto);
    expect(only.map((e) => e.vehicleId)).toEqual([punto]);
  });
});
