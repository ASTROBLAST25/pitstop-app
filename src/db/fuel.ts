/**
 * Rifornimenti nel database (SPEC.md §5.3, tabella fuel_entries; §7.1, §7.6).
 *
 * Ogni rifornimento ha una lettura dei km collegata (source 'rifornimento', source_id = id del
 * rifornimento): si crea, si aggiorna e si cancella insieme al rifornimento. source_id non è una
 * chiave esterna, quindi la lettura si cancella esplicitamente.
 */
import { nowTimestamp, type IsoDate } from '@/domain/clock';
import type { FuelEntry, FuelInput, FuelKind } from '@/domain/fuel';
import { checkReading, type ReadingCheck } from '@/domain/odometer';

import type { Db } from './database';
import { newId } from './ids';
import { listReadings } from './odometer';

interface FuelRow {
  id: string;
  vehicle_id: string;
  date: string;
  km: number;
  fuel: FuelKind;
  liters_cl: number;
  total_cents: number;
  is_full: number;
  missed_previous: number;
  station: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

function toFuelEntry(row: FuelRow): FuelEntry {
  return {
    id: row.id,
    vehicleId: row.vehicle_id,
    date: row.date,
    km: row.km,
    fuel: row.fuel,
    litersCl: row.liters_cl,
    totalCents: row.total_cents,
    isFull: row.is_full === 1,
    missedPrevious: row.missed_previous === 1,
    station: row.station,
    notes: row.notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** Rifornimenti del veicolo, dal più recente. */
export async function listFuelEntries(db: Db, vehicleId: string): Promise<FuelEntry[]> {
  const rows = await db.getAllAsync<FuelRow>(
    `SELECT * FROM fuel_entries WHERE vehicle_id = ?
     ORDER BY date DESC, km DESC, created_at DESC, id DESC`,
    [vehicleId],
  );
  return rows.map(toFuelEntry);
}

export async function getFuelEntry(db: Db, id: string): Promise<FuelEntry | null> {
  const row = await db.getFirstAsync<FuelRow>('SELECT * FROM fuel_entries WHERE id = ?', [id]);
  return row ? toFuelEntry(row) : null;
}

/** Ultimo carburante usato per il veicolo (per proporlo nelle auto bifuel). */
export async function lastUsedFuel(db: Db, vehicleId: string): Promise<FuelKind | null> {
  const row = await db.getFirstAsync<{ fuel: FuelKind }>(
    `SELECT fuel FROM fuel_entries WHERE vehicle_id = ?
     ORDER BY date DESC, km DESC, created_at DESC LIMIT 1`,
    [vehicleId],
  );
  return row?.fuel ?? null;
}

/** Distributori già usati (tutti i veicoli), dal più recente: per i suggerimenti del modulo. */
export async function listStations(db: Db): Promise<string[]> {
  const rows = await db.getAllAsync<{ station: string }>(
    `SELECT station FROM fuel_entries
     WHERE station IS NOT NULL
     GROUP BY station COLLATE NOCASE
     ORDER BY MAX(date) DESC
     LIMIT 50`,
  );
  return rows.map((r) => r.station);
}

/**
 * Controlla i km del rifornimento rispetto alle altre letture del veicolo (§7.1).
 * In modifica, la lettura già collegata al rifornimento viene esclusa dal confronto.
 */
export async function checkFuelKm(
  db: Db,
  vehicleId: string,
  candidate: { date: IsoDate; km: number },
  fuelId: string | null,
  today: IsoDate,
): Promise<ReadingCheck> {
  const readings = await listReadings(db, vehicleId);
  const linked = fuelId ? readings.find((r) => r.source === 'rifornimento' && r.sourceId === fuelId) : undefined;
  return checkReading(readings, { id: linked?.id ?? '', date: candidate.date, km: candidate.km }, today);
}

/** Salva il rifornimento e la sua lettura dei km, in una transazione. Restituisce l'id. */
export async function saveFuelEntry(
  db: Db,
  params: { id: string | null; vehicleId: string; input: FuelInput },
): Promise<string> {
  const { input } = params;
  const id = params.id ?? newId();
  const stamp = nowTimestamp();
  const values = [
    input.date,
    input.km,
    input.fuel,
    input.litersCl,
    input.totalCents,
    input.isFull ? 1 : 0,
    input.missedPrevious ? 1 : 0,
    input.station,
    input.notes,
  ];

  await db.transaction(async (tx) => {
    if (params.id === null) {
      await tx.runAsync(
        `INSERT INTO fuel_entries (id, vehicle_id, date, km, fuel, liters_cl, total_cents, is_full, missed_previous,
                                   station, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, params.vehicleId, ...values, stamp, stamp],
      );
    } else {
      const result = await tx.runAsync(
        `UPDATE fuel_entries SET date = ?, km = ?, fuel = ?, liters_cl = ?, total_cents = ?, is_full = ?,
                                 missed_previous = ?, station = ?, notes = ?, updated_at = ?
         WHERE id = ?`,
        [...values, stamp, id],
      );
      if (result.changes === 0) throw new Error('Questo rifornimento non esiste più.');
    }

    // Lettura dei km collegata: aggiornata se c'è, altrimenti creata.
    const updated = await tx.runAsync(
      `UPDATE odometer_readings SET date = ?, km = ?, updated_at = ?
       WHERE source = 'rifornimento' AND source_id = ?`,
      [input.date, input.km, stamp, id],
    );
    if (updated.changes === 0) {
      await tx.runAsync(
        `INSERT INTO odometer_readings (id, vehicle_id, date, km, source, source_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'rifornimento', ?, ?, ?)`,
        [newId(), params.vehicleId, input.date, input.km, id, stamp, stamp],
      );
    }
  });
  return id;
}

/** Elimina il rifornimento e la lettura dei km collegata. */
export async function deleteFuelEntry(db: Db, id: string): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.runAsync("DELETE FROM odometer_readings WHERE source = 'rifornimento' AND source_id = ?", [id]);
    await tx.runAsync('DELETE FROM fuel_entries WHERE id = ?', [id]);
  });
}
