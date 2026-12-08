/**
 * Dal database alle notifiche: i dati letti da loadNotificationVehicles, passati al calcolo
 * di domain/notifications.ts (SPEC.md §7.5).
 */
import { createTestDb } from '@/test-utils/node-db';
import { planNotifications } from '@/domain/notifications';
import { proposePlans } from '@/domain/standard-plans';
import type { VehicleInput } from '@/domain/vehicle';

import { prepareDatabase, type Db } from '../database';
import { loadNotificationVehicles } from '../notification-data';
import { listPlans, setPlanActive, setPlanBaseline } from '../plans';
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
  registrationDate: '2011-03-15',
  notes: null,
};

const NOW = new Date(2026, 11, 7, 10, 30);

async function setup(): Promise<{ db: Db; id: string }> {
  const db = createTestDb();
  await prepareDatabase(db);
  const id = await createVehicle(db, VEHICLE, { initialKm: 193_000, today: '2026-12-07', planKeys: proposePlans('benzina_gpl', { timingDrive: null, hasAdblue: false }).map((p) => p.key) });
  return { db, id };
}

describe('dati per le notifiche', () => {
  it('veicolo appena creato dal modello: solo la revisione stimata, nessun piano da completare', async () => {
    const { db } = await setup();
    const list = planNotifications(await loadNotificationVehicles(db), NOW);
    expect(list.slice(0, 3).map((n) => n.title)).toEqual([
      'Punto · Revisione tra 30 giorni (31/03/2027, data stimata)',
      'Punto · Revisione tra 7 giorni (31/03/2027, data stimata)',
      'Punto · Revisione scade oggi (31/03/2027, data stimata)',
    ]);
    expect(list.every((n) => n.lines.every((l) => l.includes('Revisione')))).toBe(true);
  });

  it("con l'ultima esecuzione di un piano a km arrivano i suoi avvisi e il promemoria km", async () => {
    const { db, id } = await setup();
    const oil = (await listPlans(db, id)).find((p) => p.templateItemKey === 'olio')!;
    await setPlanBaseline(db, oil.id, { date: '2025-03-15', km: 182_000 });
    const list = planNotifications(await loadNotificationVehicles(db), NOW);
    const lines = list.flatMap((n) => n.lines);
    expect(lines.some((l) => l.startsWith(`Punto · ${oil.name}`))).toBe(true);
    expect(list.find((n) => n.date === '2027-01-06')?.lines).toEqual(['Punto · Aggiorna i km: ultimo dato del 07/12/2026']);

    // Piano disattivato: spariscono i suoi avvisi e il promemoria km.
    await setPlanActive(db, oil.id, false);
    const after = planNotifications(await loadNotificationVehicles(db), NOW).flatMap((n) => n.lines);
    expect(after.some((l) => l.includes(oil.name) || l.includes('Aggiorna i km'))).toBe(false);
  });

  it('veicolo archiviato: nessuna notifica', async () => {
    const { db, id } = await setup();
    await setVehicleArchived(db, id, true);
    expect(await loadNotificationVehicles(db)).toEqual([]);
  });
});
