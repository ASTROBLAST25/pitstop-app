/**
 * Veicoli nel database (SPEC.md §5.3, tabella vehicles; §4.1 fase 1).
 *
 * - Creare un veicolo salva anche la sua lettura "iniziale" dei km, nella stessa transazione.
 * - Eliminare un veicolo cancella a cascata tutto ciò che lo riguarda.
 * - Archiviare (es. venduto) tiene lo storico ma lo toglie dal selettore.
 */
import { nowTimestamp, type IsoDate } from '@/domain/clock';
import type { FuelType, Vehicle, VehicleInput } from '@/domain/vehicle';

import type { Db } from './database';
import { newId } from './ids';

interface VehicleRow {
  id: string;
  name: string;
  make: string;
  model: string;
  year: number | null;
  fuel_type: FuelType;
  plate: string | null;
  registration_date: string | null;
  template_key: string | null;
  archived: number;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

function toVehicle(row: VehicleRow): Vehicle {
  return {
    id: row.id,
    name: row.name,
    make: row.make,
    model: row.model,
    year: row.year,
    fuelType: row.fuel_type,
    plate: row.plate,
    registrationDate: row.registration_date,
    templateKey: row.template_key,
    archived: row.archived === 1,
    notes: row.notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export interface VehicleWithKm extends Vehicle {
  currentKm: number | null;
}

/** Tutti i veicoli: prima gli attivi, poi gli archiviati, in ordine di creazione. */
export async function listVehicles(db: Db): Promise<VehicleWithKm[]> {
  const rows = await db.getAllAsync<VehicleRow & { current_km: number | null }>(
    `SELECT v.*, (SELECT MAX(r.km) FROM odometer_readings r WHERE r.vehicle_id = v.id) AS current_km
     FROM vehicles v
     ORDER BY v.archived, v.created_at, v.name`,
  );
  return rows.map((row) => ({ ...toVehicle(row), currentKm: row.current_km }));
}

export async function getVehicle(db: Db, id: string): Promise<Vehicle | null> {
  const row = await db.getFirstAsync<VehicleRow>('SELECT * FROM vehicles WHERE id = ?', [id]);
  return row ? toVehicle(row) : null;
}

/** Crea il veicolo e la lettura iniziale dei km (data = oggi). Restituisce l'id. */
export async function createVehicle(
  db: Db,
  input: VehicleInput,
  options: { initialKm: number; today: IsoDate; templateKey: string | null },
): Promise<string> {
  const id = newId();
  const stamp = nowTimestamp();
  await db.transaction(async (tx) => {
    await tx.runAsync(
      `INSERT INTO vehicles (id, name, make, model, year, fuel_type, plate, registration_date, template_key, archived, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`,
      [
        id,
        input.name,
        input.make,
        input.model,
        input.year,
        input.fuelType,
        input.plate,
        input.registrationDate,
        options.templateKey,
        input.notes,
        stamp,
        stamp,
      ],
    );
    await tx.runAsync(
      `INSERT INTO odometer_readings (id, vehicle_id, date, km, source, source_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'iniziale', NULL, ?, ?)`,
      [newId(), id, options.today, options.initialKm, stamp, stamp],
    );
  });
  return id;
}

export async function updateVehicle(db: Db, id: string, input: VehicleInput): Promise<void> {
  await db.runAsync(
    `UPDATE vehicles SET name = ?, make = ?, model = ?, year = ?, fuel_type = ?, plate = ?,
       registration_date = ?, notes = ?, updated_at = ?
     WHERE id = ?`,
    [
      input.name,
      input.make,
      input.model,
      input.year,
      input.fuelType,
      input.plate,
      input.registrationDate,
      input.notes,
      nowTimestamp(),
      id,
    ],
  );
}

export async function setVehicleArchived(db: Db, id: string, archived: boolean): Promise<void> {
  await db.runAsync('UPDATE vehicles SET archived = ?, updated_at = ? WHERE id = ?', [
    archived ? 1 : 0,
    nowTimestamp(),
    id,
  ]);
}

/** Cosa verrebbe cancellato eliminando il veicolo (per il messaggio di conferma). */
export interface DeletionSummary {
  readings: number;
  services: number;
  photos: number;
}

export async function getDeletionSummary(db: Db, id: string): Promise<DeletionSummary> {
  const row = await db.getFirstAsync<DeletionSummary>(
    `SELECT
       (SELECT COUNT(*) FROM odometer_readings WHERE vehicle_id = ?1) AS readings,
       (SELECT COUNT(*) FROM service_records WHERE vehicle_id = ?1) AS services,
       (SELECT COUNT(*) FROM attachments a JOIN service_records s ON s.id = a.service_record_id
        WHERE s.vehicle_id = ?1) AS photos`,
    [id],
  );
  return { readings: row?.readings ?? 0, services: row?.services ?? 0, photos: row?.photos ?? 0 };
}

/**
 * Elimina il veicolo e, a cascata, tutti i suoi dati.
 * Restituisce i nomi dei file delle sue foto, da cancellare dal disco dopo l'eliminazione.
 */
export async function deleteVehicle(db: Db, id: string): Promise<string[]> {
  let fileNames: string[] = [];
  await db.transaction(async (tx) => {
    const rows = await tx.getAllAsync<{ file_name: string }>(
      `SELECT a.file_name FROM attachments a JOIN service_records s ON s.id = a.service_record_id
       WHERE s.vehicle_id = ?`,
      [id],
    );
    fileNames = rows.map((r) => r.file_name);
    await tx.runAsync('DELETE FROM vehicles WHERE id = ?', [id]);
  });
  return fileNames;
}

/** Altri veicoli con la stessa targa (per l'avviso: il salvataggio resta consentito). */
export async function findVehiclesWithPlate(db: Db, plate: string, excludeId: string | null): Promise<Vehicle[]> {
  const rows = await db.getAllAsync<VehicleRow>('SELECT * FROM vehicles WHERE plate = ? AND id IS NOT ?', [
    plate,
    excludeId,
  ]);
  return rows.map(toVehicle);
}

/**
 * I km iniziali si possono correggere solo finché il veicolo ha la sola lettura iniziale.
 * Restituisce la lettura iniziale modificabile, oppure null.
 */
export async function getEditableInitialReading(db: Db, vehicleId: string): Promise<{ id: string; km: number } | null> {
  const rows = await db.getAllAsync<{ id: string; km: number; source: string }>(
    'SELECT id, km, source FROM odometer_readings WHERE vehicle_id = ?',
    [vehicleId],
  );
  if (rows.length === 1 && rows[0].source === 'iniziale') return { id: rows[0].id, km: rows[0].km };
  return null;
}

/** Aggiorna veicolo e (se ancora modificabile) km iniziali, insieme. */
export async function updateVehicleAndInitialKm(
  db: Db,
  id: string,
  input: VehicleInput,
  initialKm: number | null,
): Promise<void> {
  const editable = initialKm === null ? null : await getEditableInitialReading(db, id);
  await db.transaction(async (tx) => {
    await updateVehicle(tx, id, input);
    if (editable && initialKm !== null) {
      await tx.runAsync('UPDATE odometer_readings SET km = ?, updated_at = ? WHERE id = ?', [
        initialKm,
        nowTimestamp(),
        editable.id,
      ]);
    }
  });
}

/**
 * Solo strumenti sviluppatore: cancella tutti i veicoli (con interventi e foto, a cascata)
 * e le impostazioni. I file delle foto vanno cancellati a parte (storage/photos.ts).
 */
export async function deleteAllData(db: Db): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.execAsync('DELETE FROM vehicles; DELETE FROM settings;');
  });
}
