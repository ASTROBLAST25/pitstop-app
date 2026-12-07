/**
 * Letture del contachilometri nel database (SPEC.md §5.3, tabella odometer_readings).
 * Le regole di coerenza sono in src/domain/odometer.ts.
 */
import type { IsoDate } from '@/domain/clock';
import { currentKm, type Reading, type ReadingSource } from '@/domain/odometer';

import type { Db } from './database';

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
}

function toReading(row: ReadingRow): StoredReading {
  return {
    id: row.id,
    vehicleId: row.vehicle_id,
    date: row.date,
    km: row.km,
    source: row.source,
    sourceId: row.source_id,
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
