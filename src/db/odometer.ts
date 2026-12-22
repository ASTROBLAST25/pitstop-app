/**
 * Letture del contachilometri nel database (SPEC.md §5.3, tabella odometer_readings).
 * Le regole di coerenza sono in src/domain/odometer.ts.
 */
import { nowTimestamp, type IsoDate } from '@/domain/clock';
import { checkReading, currentKm, type Reading, type ReadingCheck, type ReadingSource } from '@/domain/odometer';

import type { Db } from './database';
import { newId } from './ids';

export interface StoredReading extends Reading {
  vehicleId: string;
  source: ReadingSource;
  sourceId: string | null;
}

interface ReadingRow {
  id: string;
  vehicle_id: string;
  date: string;
  km: number;
  source: ReadingSource;
  source_id: string | null;
  confirmed: number;
}

function toReading(row: ReadingRow): StoredReading {
  return {
    id: row.id,
    vehicleId: row.vehicle_id,
    date: row.date,
    km: row.km,
    source: row.source,
    sourceId: row.source_id,
    confirmed: row.confirmed === 1,
  };
}

export async function listReadings(db: Db, vehicleId: string): Promise<StoredReading[]> {
  const rows = await db.getAllAsync<ReadingRow>(
    'SELECT * FROM odometer_readings WHERE vehicle_id = ? ORDER BY date, km',
    [vehicleId],
  );
  return rows.map(toReading);
}

/** Km attuali del veicolo e data dell'ultima lettura. */
export async function getCurrentKm(db: Db, vehicleId: string): Promise<{ km: number; date: IsoDate } | null> {
  return currentKm(await listReadings(db, vehicleId));
}

/** Controlla una nuova lettura manuale rispetto alle altre (§7.1). */
export async function checkNewReading(
  db: Db,
  vehicleId: string,
  candidate: { date: IsoDate; km: number },
  today: IsoDate,
): Promise<ReadingCheck> {
  return checkReading(await listReadings(db, vehicleId), { id: '', ...candidate }, today);
}

/** "Aggiorna km": salva una lettura manuale. `confirmed`: l'utente ha confermato un salto grande (P86). */
export async function addManualReading(
  db: Db,
  vehicleId: string,
  reading: { date: IsoDate; km: number; confirmed?: boolean },
): Promise<string> {
  const id = newId();
  const stamp = nowTimestamp();
  await db.runAsync(
    `INSERT INTO odometer_readings (id, vehicle_id, date, km, source, source_id, confirmed, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'manuale', NULL, ?, ?, ?)`,
    [id, vehicleId, reading.date, reading.km, reading.confirmed ? 1 : 0, stamp, stamp],
  );
  return id;
}

/**
 * Elimina una lettura manuale. Le letture iniziali, degli interventi e dei rifornimenti
 * si cambiano solo dal loro modulo.
 */
export async function deleteManualReading(db: Db, id: string): Promise<void> {
  await db.runAsync("DELETE FROM odometer_readings WHERE id = ? AND source = 'manuale'", [id]);
}
