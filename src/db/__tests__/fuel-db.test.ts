/**
 * Test dei rifornimenti nel database: lettura dei km collegata, controllo dei km, eliminazioni,
 * ultimo carburante usato, distributori (SPEC.md §5.3, §7.1, §7.6).
 */
import { createTestDb } from '@/test-utils/node-db';
import type { FuelInput } from '@/domain/fuel';
import type { VehicleInput } from '@/domain/vehicle';

import { prepareDatabase, type Db } from '../database';
import {
  checkFuelKm,
  deleteFuelEntry,
  getFuelEntry,
  lastUsedFuel,
  listFuelEntries,
  listStations,
  saveFuelEntry,
} from '../fuel';
import { getCurrentKm, listReadings } from '../odometer';
import { getDataStats } from '../services';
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

const FUEL: FuelInput = {
  date: '2026-12-01',
  km: 193400,
  fuel: 'gpl',
  litersCl: 3512,
  totalCents: 2850,
  isFull: true,
  missedPrevious: false,
  station: 'Q8 via Roma',
  notes: null,
};

async function setup(): Promise<{ db: Db; vehicleId: string }> {
  const db = createTestDb();
  await prepareDatabase(db);
  // Lettura iniziale: 193.000 km il 20/11/2026
  const vehicleId = await createVehicle(db, VEHICLE, { initialKm: 193000, today: '2026-11-20', planKeys: null });
  return { db, vehicleId };
}

const fuelReadings = async (db: Db, vehicleId: string) =>
  (await listReadings(db, vehicleId)).filter((r) => r.source === 'rifornimento');

describe('rifornimenti', () => {
  it('salvare un rifornimento crea la lettura dei km collegata e aggiorna i km attuali', async () => {
    const { db, vehicleId } = await setup();
    const id = await saveFuelEntry(db, { id: null, vehicleId, input: FUEL });
    expect(await getFuelEntry(db, id)).toMatchObject({ ...FUEL, id, vehicleId });
    expect(await getCurrentKm(db, vehicleId)).toEqual({ km: 193400, date: '2026-12-01' });
    expect(await fuelReadings(db, vehicleId)).toEqual([expect.objectContaining({ sourceId: id, km: 193400, date: '2026-12-01' })]);
  });

  it('modificare un rifornimento aggiorna la stessa lettura, senza duplicarla', async () => {
    const { db, vehicleId } = await setup();
    const id = await saveFuelEntry(db, { id: null, vehicleId, input: FUEL });
    await saveFuelEntry(db, { id, vehicleId, input: { ...FUEL, km: 193450, isFull: false, missedPrevious: true } });
    const linked = await fuelReadings(db, vehicleId);
    expect(linked).toHaveLength(1);
    expect(linked[0].km).toBe(193450);
    expect(await getFuelEntry(db, id)).toMatchObject({ km: 193450, isFull: false, missedPrevious: true });
  });

  it('modificare un rifornimento che non esiste più dà errore e non crea letture', async () => {
    const { db, vehicleId } = await setup();
    await expect(saveFuelEntry(db, { id: 'sparito', vehicleId, input: FUEL })).rejects.toThrow('non esiste più');
    expect(await fuelReadings(db, vehicleId)).toEqual([]);
  });

  it('eliminare un rifornimento cancella anche la sua lettura dei km', async () => {
    const { db, vehicleId } = await setup();
    const id = await saveFuelEntry(db, { id: null, vehicleId, input: FUEL });
    await deleteFuelEntry(db, id);
    expect(await getFuelEntry(db, id)).toBeNull();
    expect(await fuelReadings(db, vehicleId)).toEqual([]);
    expect(await getCurrentKm(db, vehicleId)).toEqual({ km: 193000, date: '2026-11-20' });
  });

  it('elenca dal più recente; ultimo carburante usato', async () => {
    const { db, vehicleId } = await setup();
    expect(await lastUsedFuel(db, vehicleId)).toBeNull();
    await saveFuelEntry(db, { id: null, vehicleId, input: { ...FUEL, date: '2026-11-25', km: 193200 } });
    await saveFuelEntry(db, { id: null, vehicleId, input: { ...FUEL, fuel: 'benzina' } });
    const list = await listFuelEntries(db, vehicleId);
    expect(list.map((e) => [e.date, e.fuel])).toEqual([
      ['2026-12-01', 'benzina'],
      ['2026-11-25', 'gpl'],
    ]);
    expect(await lastUsedFuel(db, vehicleId)).toBe('benzina');
  });

  it('controllo dei km: in modifica esclude la propria lettura', async () => {
    const { db, vehicleId } = await setup();
    const id = await saveFuelEntry(db, { id: null, vehicleId, input: FUEL });
    // Più basso della lettura iniziale (193.000 il 20/11): rifiutato.
    expect((await checkFuelKm(db, vehicleId, { date: '2026-12-02', km: 192000 }, null, '2026-12-08')).ok).toBe(false);
    // Un nuovo rifornimento prima di quello del 01/12 ma con più km: rifiutato.
    expect((await checkFuelKm(db, vehicleId, { date: '2026-11-30', km: 193500 }, null, '2026-12-08')).ok).toBe(false);
    // Lo stesso rifornimento spostato a 193.300 km: ammesso (la sua vecchia lettura non conta).
    expect((await checkFuelKm(db, vehicleId, { date: '2026-12-01', km: 193300 }, id, '2026-12-08')).ok).toBe(true);
  });

  it('distributori: una volta sola, dal più recente', async () => {
    const { db, vehicleId } = await setup();
    await saveFuelEntry(db, { id: null, vehicleId, input: { ...FUEL, date: '2026-11-21', km: 193100, station: 'Eni' } });
    await saveFuelEntry(db, { id: null, vehicleId, input: { ...FUEL, date: '2026-11-22', km: 193150, station: 'q8 VIA ROMA' } });
    await saveFuelEntry(db, { id: null, vehicleId, input: { ...FUEL, station: 'Q8 via Roma' } });
    await saveFuelEntry(db, { id: null, vehicleId, input: { ...FUEL, km: 193500, station: null } });
    const stations = await listStations(db);
    expect(stations).toHaveLength(2);
    expect(stations[1]).toBe('Eni');
  });

  it('eliminare il veicolo conta e cancella i rifornimenti', async () => {
    const { db, vehicleId } = await setup();
    await saveFuelEntry(db, { id: null, vehicleId, input: FUEL });
    expect(await getDeletionSummary(db, vehicleId)).toMatchObject({ fuel: 1, readings: 2 });
    expect(await getDataStats(db)).toMatchObject({ fuel: 1 });
    await deleteVehicle(db, vehicleId);
    expect(await getDataStats(db)).toMatchObject({ vehicles: 0, fuel: 0 });
    expect(await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM odometer_readings')).toEqual({ n: 0 });
  });

  it('il database rifiuta litri o importo a zero e carburanti sconosciuti', async () => {
    const { db, vehicleId } = await setup();
    await expect(saveFuelEntry(db, { id: null, vehicleId, input: { ...FUEL, litersCl: 0 } })).rejects.toThrow();
    await expect(saveFuelEntry(db, { id: null, vehicleId, input: { ...FUEL, totalCents: 0 } })).rejects.toThrow();
    await expect(
      saveFuelEntry(db, { id: null, vehicleId, input: { ...FUEL, fuel: 'metano' as FuelInput['fuel'] } }),
    ).rejects.toThrow();
    expect(await listFuelEntries(db, vehicleId)).toEqual([]);
    expect(await fuelReadings(db, vehicleId)).toEqual([]);
  });
});
