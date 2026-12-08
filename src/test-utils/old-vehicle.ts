/**
 * Solo per i test di migrazione: crea un veicolo e la sua lettura iniziale con le colonne che
 * esistono dalla prima struttura del database. Il codice di oggi (createVehicle) scrive anche
 * colonne aggiunte dopo (per esempio la distribuzione, v8), che le strutture vecchie non hanno.
 */
import type { Db } from '@/db/database';
import { newId } from '@/db/ids';
import type { VehicleInput } from '@/domain/vehicle';

export async function createOldVehicle(db: Db, input: VehicleInput, initialKm: number, today: string): Promise<string> {
  const id = newId();
  await db.runAsync(
    `INSERT INTO vehicles (id, name, make, model, year, fuel_type, plate, registration_date, template_key, archived, notes, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, 0, ?, 'x', 'x')`,
    [id, input.name, input.make, input.model, input.year, input.fuelType, input.plate, input.registrationDate, input.notes],
  );
  await db.runAsync(
    `INSERT INTO odometer_readings (id, vehicle_id, date, km, source, source_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'iniziale', NULL, 'x', 'x')`,
    [newId(), id, today, initialKm],
  );
  return id;
}
