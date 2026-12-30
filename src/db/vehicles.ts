/**
 * Veicoli nel database (SPEC.md §5.3, tabella vehicles; §4.1 fase 1).
 *
 * - Creare un veicolo salva anche la sua lettura "iniziale" dei km, nella stessa transazione,
 *   e i piani scelti tra quelli proposti per la sua alimentazione (v1.1, §5.5) con le scadenze
 *   amministrative, tutti "da completare".
 * - Eliminare un veicolo cancella a cascata tutto ciò che lo riguarda.
 * - Archiviare (es. venduto) tiene lo storico ma lo toglie dal selettore.
 */
import { nowTimestamp, type IsoDate } from '@/domain/clock';
import { proposeDeadlines, STANDARD_PLANS, type TimingDrive } from '@/domain/standard-plans';
import type { FuelType, Vehicle, VehicleInput } from '@/domain/vehicle';
import { hasSpecs, parseSpecs, type VehicleSpecs } from '@/domain/vehicle-specs';

import type { Db } from './database';
import { insertStandardDeadlines, refreshEstimatedRevision } from './deadlines';
import { newId } from './ids';
import { insertStandardPlans } from './plans';
import { getSetting, setSetting, SETTING_KEYS } from './settings';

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
  timing_drive: string | null;
  has_adblue: number;
  archived: number;
  notes: string | null;
  photo_file: string | null;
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
    timingDrive: row.timing_drive === 'cinghia' || row.timing_drive === 'catena' ? (row.timing_drive as TimingDrive) : null,
    hasAdblue: row.has_adblue === 1,
    archived: row.archived === 1,
    notes: row.notes,
    photoFile: row.photo_file ?? null,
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

/**
 * Crea il veicolo, la lettura iniziale dei km (data = oggi) e i piani scelti tra quelli proposti
 * (chiavi di STANDARD_PLANS) con le scadenze amministrative. Senza piani scelti (null) non crea né
 * piani né scadenze. Restituisce l'id.
 */
export async function createVehicle(
  db: Db,
  input: VehicleInput,
  options: {
    initialKm: number;
    today: IsoDate;
    planKeys: readonly string[] | null;
    /** Auto nuova (v1.1, SPEC P47): piani dall'immatricolazione a 0 km, revisione e serbatoio GPL certi. */
    isNew?: boolean;
  },
): Promise<string> {
  const id = newId();
  const stamp = nowTimestamp();
  await db.transaction(async (tx) => {
    await tx.runAsync(
      `INSERT INTO vehicles (id, name, make, model, year, fuel_type, plate, registration_date, template_key,
         timing_drive, has_adblue, archived, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, 0, ?, ?, ?)`,
      [
        id,
        input.name,
        input.make,
        input.model,
        input.year,
        input.fuelType,
        input.plate,
        input.registrationDate,
        input.timingDrive,
        input.hasAdblue ? 1 : 0,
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
    if (options.planKeys !== null) {
      const start = options.isNew ? input.registrationDate : null;
      await insertStandardPlans(
        tx,
        id,
        STANDARD_PLANS.filter((p) => options.planKeys?.includes(p.key)),
        start,
      );
      await insertStandardDeadlines(tx, id, proposeDeadlines(input.fuelType), {
        registrationDate: input.registrationDate,
        today: options.today,
        isNew: options.isNew,
      });
    }
  });
  return id;
}

/**
 * Aggiunge a un veicolo esistente i piani proposti scelti (chiavi di STANDARD_PLANS) e le
 * scadenze amministrative che gli mancano. Con `withDeadlines: false` solo i piani: dopo «Modifica
 * auto» un bollo eliminato apposta non deve tornare (il serbatoio GPL lo aggiunge addGplTankDeadline).
 * Restituisce quanti piani ha creato.
 */
export async function addStandardPlansToVehicle(
  db: Db,
  vehicleId: string,
  planKeys: readonly string[],
  today: IsoDate,
  { withDeadlines = true }: { withDeadlines?: boolean } = {},
): Promise<number> {
  const vehicle = await getVehicle(db, vehicleId);
  if (!vehicle) return 0;
  const plans = STANDARD_PLANS.filter((p) => planKeys.includes(p.key));
  await db.transaction(async (tx) => {
    await insertStandardPlans(tx, vehicleId, plans);
    if (!withDeadlines) return;
    await insertStandardDeadlines(tx, vehicleId, proposeDeadlines(vehicle.fuelType), {
      registrationDate: vehicle.registrationDate,
      today,
    });
  });
  return plans.length;
}

/**
 * La scadenza del serbatoio GPL di un'auto a cui si è appena messo il GPL: da completare. Restituisce
 * false se ce n'è già una aperta.
 */
export async function addGplTankDeadline(db: Db, vehicleId: string, today: IsoDate): Promise<boolean> {
  const vehicle = await getVehicle(db, vehicleId);
  if (!vehicle) return false;
  let added = false;
  await db.transaction(async (tx) => {
    const open = await tx.getFirstAsync<{ id: string }>(
      "SELECT id FROM admin_deadlines WHERE vehicle_id = ? AND type = 'serbatoio_gpl' AND status = 'aperta'",
      [vehicleId],
    );
    if (open) return;
    await insertStandardDeadlines(
      tx,
      vehicleId,
      proposeDeadlines(vehicle.fuelType).filter((d) => d.type === 'serbatoio_gpl'),
      { registrationDate: vehicle.registrationDate, today },
    );
    added = vehicle.fuelType === 'benzina_gpl';
  });
  return added;
}

/**
 * true se un'auto a GPL non ha mai avuto la scadenza del serbatoio (il GPL messo prima della P112): le
 * Scadenze propongono di aggiungerla, finché non si risponde «Non serve».
 */
export async function lacksGplTankDeadline(db: Db, vehicleId: string): Promise<boolean> {
  const vehicle = await getVehicle(db, vehicleId);
  if (vehicle?.fuelType !== 'benzina_gpl') return false;
  const dismissed = await getSetting<string[]>(db, SETTING_KEYS.gplTankDismissed);
  if (dismissed?.includes(vehicleId)) return false;
  const any = await db.getFirstAsync<{ id: string }>(
    "SELECT id FROM admin_deadlines WHERE vehicle_id = ? AND type = 'serbatoio_gpl'",
    [vehicleId],
  );
  return !any;
}

/** «Non serve», o scadenza del serbatoio eliminata: non proporla più per quest'auto. */
export async function dismissGplTankDeadline(db: Db, vehicleId: string): Promise<void> {
  const dismissed = (await getSetting<string[]>(db, SETTING_KEYS.gplTankDismissed)) ?? [];
  if (!dismissed.includes(vehicleId)) await setSetting(db, SETTING_KEYS.gplTankDismissed, [...dismissed, vehicleId]);
}

export async function updateVehicle(db: Db, id: string, input: VehicleInput): Promise<void> {
  await db.runAsync(
    `UPDATE vehicles SET name = ?, make = ?, model = ?, year = ?, fuel_type = ?, plate = ?,
       registration_date = ?, notes = ?, timing_drive = ?, has_adblue = ?, updated_at = ?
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
      input.timingDrive,
      input.hasAdblue ? 1 : 0,
      nowTimestamp(),
      id,
    ],
  );
}

/** Scheda tecnica (P124): vuota se non è mai stata compilata. */
export async function getVehicleSpecs(db: Db, id: string): Promise<VehicleSpecs> {
  const row = await db.getFirstAsync<{ specs: string | null }>('SELECT specs FROM vehicles WHERE id = ?', [id]);
  return parseSpecs(row?.specs ?? null);
}

export async function saveVehicleSpecs(db: Db, id: string, specs: VehicleSpecs): Promise<void> {
  await db.runAsync('UPDATE vehicles SET specs = ?, updated_at = ? WHERE id = ?', [
    hasSpecs(specs) ? JSON.stringify(specs) : null,
    nowTimestamp(),
    id,
  ]);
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
  plans: number;
  deadlines: number;
  fuel: number;
}

export async function getDeletionSummary(db: Db, id: string): Promise<DeletionSummary> {
  const row = await db.getFirstAsync<DeletionSummary>(
    `SELECT
       (SELECT COUNT(*) FROM odometer_readings WHERE vehicle_id = ?1) AS readings,
       (SELECT COUNT(*) FROM service_records WHERE vehicle_id = ?1) AS services,
       (SELECT COUNT(*) FROM attachments a JOIN service_records s ON s.id = a.service_record_id
        WHERE s.vehicle_id = ?1) AS photos,
       (SELECT COUNT(*) FROM maintenance_plans WHERE vehicle_id = ?1) AS plans,
       (SELECT COUNT(*) FROM admin_deadlines WHERE vehicle_id = ?1) AS deadlines,
       (SELECT COUNT(*) FROM fuel_entries WHERE vehicle_id = ?1) AS fuel`,
    [id],
  );
  return {
    readings: row?.readings ?? 0,
    services: row?.services ?? 0,
    photos: row?.photos ?? 0,
    plans: row?.plans ?? 0,
    deadlines: row?.deadlines ?? 0,
    fuel: row?.fuel ?? 0,
  };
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
    // Anche i file allegati agli interventi (v1.5, P74), se il database ha già la loro tabella.
    const hasDocuments = await tx.getFirstAsync<{ ok: number }>(
      "SELECT 1 AS ok FROM sqlite_master WHERE type = 'table' AND name = 'service_documents'",
    );
    if (hasDocuments) {
      const docs = await tx.getAllAsync<{ file_name: string }>(
        `SELECT d.file_name FROM service_documents d JOIN service_records s ON s.id = d.service_record_id
         WHERE s.vehicle_id = ?`,
        [id],
      );
      fileNames.push(...docs.map((r) => r.file_name));
    }
    // Anche la foto dell'auto (v1.4, P62).
    // SELECT *: funziona anche su un database di prima della v12 (senza la colonna).
    const vehicle = await tx.getFirstAsync<{ photo_file?: string | null }>('SELECT * FROM vehicles WHERE id = ?', [id]);
    if (vehicle?.photo_file) fileNames.push(vehicle.photo_file);
    await tx.runAsync('DELETE FROM vehicles WHERE id = ?', [id]);
  });
  return fileNames;
}

/**
 * Foto dell'auto (v1.4, P62): imposta (o toglie, con null) il file. Restituisce il file di prima,
 * da cancellare dal disco dopo il salvataggio.
 */
export async function setVehiclePhoto(db: Db, id: string, fileName: string | null): Promise<string | null> {
  let previous: string | null = null;
  await db.transaction(async (tx) => {
    const row = await tx.getFirstAsync<{ photo_file: string | null }>('SELECT photo_file FROM vehicles WHERE id = ?', [id]);
    if (!row) throw new Error('Auto non trovata.');
    previous = row.photo_file;
    await tx.runAsync('UPDATE vehicles SET photo_file = ?, updated_at = ? WHERE id = ?', [fileName, nowTimestamp(), id]);
  });
  return previous;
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

/**
 * Aggiorna veicolo e (se ancora modificabile) km iniziali, insieme.
 * Se cambia la data di immatricolazione, ricalcola la revisione stimata (§7.4).
 */
export async function updateVehicleAndInitialKm(
  db: Db,
  id: string,
  input: VehicleInput,
  initialKm: number | null,
  today: IsoDate,
): Promise<void> {
  const editable = initialKm === null ? null : await getEditableInitialReading(db, id);
  const before = await getVehicle(db, id);
  await db.transaction(async (tx) => {
    await updateVehicle(tx, id, input);
    if (before && before.registrationDate !== input.registrationDate) {
      await refreshEstimatedRevision(tx, id, input.registrationDate, today);
    }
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
 * Solo strumenti sviluppatore: cancella tutti i veicoli (con interventi, foto, piani e scadenze, a cascata)
 * e le impostazioni. I file delle foto vanno cancellati a parte (storage/photos.ts).
 */
export async function deleteAllData(db: Db): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.execAsync('DELETE FROM vehicles; DELETE FROM settings;');
  });
}
