/**
 * Interventi e foto nel database (SPEC.md §5.3, tabelle service_records e attachments; §7.1).
 *
 * - Ogni intervento ha una lettura dei km collegata (source 'intervento', source_id = id
 *   dell'intervento): si crea, si aggiorna e si cancella insieme all'intervento.
 * - Qui si salvano solo i NOMI dei file delle foto. Copiare e cancellare i file è compito di
 *   src/storage/photos.ts: le funzioni che tolgono foto restituiscono i nomi dei file da
 *   cancellare DOPO che la transazione è andata a buon fine.
 * - v1.5 (P74): i file allegati (PDF e immagini, tabella service_documents) seguono le stesse regole;
 *   i loro file stanno nella stessa cartella delle foto (storage/documents.ts).
 */
import type { IsoDate } from '@/domain/clock';
import { checkReading, type ReadingCheck } from '@/domain/odometer';
import { MAX_DOCUMENTS } from '@/domain/documents';
import type { PlanInput } from '@/domain/plan';
import { DEADLINE_JOB_LABELS, MAX_PHOTOS, type ServiceCategory, type ServiceInput, type ServiceRecord } from '@/domain/service';
import { nowTimestamp } from '@/domain/clock';

import type { Db } from './database';
import { closeDeadline, closeDeadlineByService, closeTyreDeadline } from './deadlines';
import { newId } from './ids';
import { listReadings } from './odometer';
import { insertPlanInTransaction, replaceServicePlans } from './plans';

interface ServiceRow {
  id: string;
  vehicle_id: string;
  date: string;
  km: number;
  category: ServiceCategory;
  title: string;
  workshop: string | null;
  cost_cents: number | null;
  notes: string | null;
  icon: string | null;
  created_at: string;
  updated_at: string;
}

function toServiceRecord(row: ServiceRow): ServiceRecord {
  return {
    id: row.id,
    vehicleId: row.vehicle_id,
    date: row.date,
    km: row.km,
    category: row.category,
    title: row.title,
    workshop: row.workshop,
    costCents: row.cost_cents,
    notes: row.notes,
    icon: row.icon ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export interface ServiceListItem extends ServiceRecord {
  photoCount: number;
  /** File allegati (PDF e immagini), contati a parte dalle foto. */
  documentCount: number;
  /** Nomi delle manutenzioni spuntate in "Cosa hai fatto?" (per la ricerca, v1.1). */
  jobNames: string[];
}

export interface Attachment {
  id: string;
  serviceRecordId: string;
  fileName: string;
  width: number;
  height: number;
  sizeBytes: number;
  position: number;
}

/** File allegato a un intervento (v1.5, P74). */
export interface ServiceDocument {
  id: string;
  serviceRecordId: string;
  fileName: string;
  /** Il nome originale, solo da mostrare. */
  displayName: string;
  mimeType: string;
  sizeBytes: number;
  position: number;
}

/** File già copiato in allegati/, da registrare nel database. */
export interface NewDocument {
  fileName: string;
  displayName: string;
  mimeType: string;
  sizeBytes: number;
}

/** Foto già copiata in allegati/, da registrare nel database. */
export interface NewAttachment {
  fileName: string;
  width: number;
  height: number;
  sizeBytes: number;
}

/** Interventi del veicolo, dal più recente, con il numero di foto e di file allegati. */
export async function listServiceRecords(db: Db, vehicleId: string): Promise<ServiceListItem[]> {
  const rows = await db.getAllAsync<ServiceRow & { photo_count: number; document_count: number }>(
    `SELECT s.*, (SELECT COUNT(*) FROM attachments a WHERE a.service_record_id = s.id) AS photo_count,
       (SELECT COUNT(*) FROM service_documents d WHERE d.service_record_id = s.id) AS document_count
     FROM service_records s
     WHERE s.vehicle_id = ?
     ORDER BY s.date DESC, s.km DESC, s.created_at DESC`,
    [vehicleId],
  );
  // Lavori spuntati (manutenzioni collegate): la ricerca trova "filtro aria" anche nel tagliando.
  const links = await db.getAllAsync<{ id: string; name: string }>(
    `SELECT l.service_record_id AS id, p.name FROM service_record_plans l
     JOIN maintenance_plans p ON p.id = l.plan_id
     JOIN service_records s ON s.id = l.service_record_id
     WHERE s.vehicle_id = ?
     ORDER BY p.position, p.created_at`,
    [vehicleId],
  );
  const jobs = new Map<string, string[]>();
  for (const link of links) {
    const list = jobs.get(link.id);
    if (list) list.push(link.name);
    else jobs.set(link.id, [link.name]);
  }
  return rows.map((row) => ({ ...toServiceRecord(row), photoCount: row.photo_count, documentCount: row.document_count, jobNames: jobs.get(row.id) ?? [] }));
}

export async function getServiceRecord(db: Db, id: string): Promise<ServiceRecord | null> {
  const row = await db.getFirstAsync<ServiceRow>('SELECT * FROM service_records WHERE id = ?', [id]);
  return row ? toServiceRecord(row) : null;
}

export async function listAttachments(db: Db, serviceRecordId: string): Promise<Attachment[]> {
  const rows = await db.getAllAsync<{
    id: string;
    service_record_id: string;
    file_name: string;
    width: number;
    height: number;
    size_bytes: number;
    position: number;
  }>('SELECT * FROM attachments WHERE service_record_id = ? ORDER BY position, created_at', [serviceRecordId]);
  return rows.map((r) => ({
    id: r.id,
    serviceRecordId: r.service_record_id,
    fileName: r.file_name,
    width: r.width,
    height: r.height,
    sizeBytes: r.size_bytes,
    position: r.position,
  }));
}

export async function listDocuments(db: Db, serviceRecordId: string): Promise<ServiceDocument[]> {
  const rows = await db.getAllAsync<{
    id: string;
    service_record_id: string;
    file_name: string;
    display_name: string;
    mime_type: string;
    size_bytes: number;
    position: number;
  }>('SELECT * FROM service_documents WHERE service_record_id = ? ORDER BY position, created_at', [serviceRecordId]);
  return rows.map((r) => ({
    id: r.id,
    serviceRecordId: r.service_record_id,
    fileName: r.file_name,
    displayName: r.display_name,
    mimeType: r.mime_type,
    sizeBytes: r.size_bytes,
    position: r.position,
  }));
}

/** Officine già usate (tutti i veicoli), dalla più recente: per i suggerimenti del modulo. */
export async function listWorkshops(db: Db): Promise<string[]> {
  const rows = await db.getAllAsync<{ workshop: string }>(
    `SELECT workshop FROM service_records
     WHERE workshop IS NOT NULL
     GROUP BY workshop COLLATE NOCASE
     ORDER BY MAX(date) DESC
     LIMIT 50`,
  );
  return rows.map((r) => r.workshop);
}

/**
 * Controlla i km dell'intervento rispetto alle altre letture del veicolo (§7.1).
 * In modifica, la lettura già collegata all'intervento viene esclusa dal confronto.
 */
export async function checkServiceKm(
  db: Db,
  vehicleId: string,
  candidate: { date: IsoDate; km: number },
  serviceId: string | null,
  today: IsoDate,
): Promise<ReadingCheck> {
  const readings = await listReadings(db, vehicleId);
  const linked = serviceId ? readings.find((r) => r.source === 'intervento' && r.sourceId === serviceId) : undefined;
  return checkReading(readings, { id: linked?.id ?? '', date: candidate.date, km: candidate.km }, today);
}

export interface SaveServiceParams {
  /** null = nuovo intervento. */
  id: string | null;
  vehicleId: string;
  input: ServiceInput;
  /** L'utente ha confermato un salto grande dei km (P86). */
  kmConfirmed?: boolean;
  addPhotos: readonly NewAttachment[];
  removeAttachmentIds: readonly string[];
  /** File allegati da aggiungere e da togliere (v1.5, P74). */
  addDocuments?: readonly NewDocument[];
  removeDocumentIds?: readonly string[];
  /** Piani eseguiti con questo intervento (sostituiscono quelli collegati prima). */
  planIds: readonly string[];
  /** Gomme montate: la scadenza delle gomme da chiudere con questo intervento (v1.1). */
  tyreDeadlineId?: string | null;
  /** Revisione o collaudo del serbatoio GPL fatti con questo intervento: chiude la loro scadenza (P82). */
  closeDeadlineTypes?: readonly ('revisione' | 'serbatoio_gpl')[];
  /** «Ricordamelo di nuovo»: scadenze nuove da creare e collegare a questo intervento. */
  newPlans?: readonly PlanInput[];
}

/**
 * Salva l'intervento, la sua lettura dei km e le foto, tutto in una transazione.
 * Restituisce l'id e i nomi dei file delle foto tolte, da cancellare dal disco dopo il salvataggio.
 */
export async function saveServiceRecord(
  db: Db,
  params: SaveServiceParams,
): Promise<{ id: string; removedFileNames: string[] }> {
  const { input } = params;
  const id = params.id ?? newId();
  const stamp = nowTimestamp();
  const removedFileNames: string[] = [];

  await db.transaction(async (tx) => {
    if (params.id === null) {
      await tx.runAsync(
        `INSERT INTO service_records (id, vehicle_id, date, km, category, title, workshop, cost_cents, notes, icon, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, params.vehicleId, input.date, input.km, input.category, input.title, input.workshop, input.costCents, input.notes, input.icon ?? null, stamp, stamp],
      );
    } else {
      // L'icona cambia solo se il modulo la manda (icon assente = resta com'è).
      const withIcon = input.icon !== undefined;
      const result = await tx.runAsync(
        `UPDATE service_records SET date = ?, km = ?, category = ?, title = ?, workshop = ?, cost_cents = ?, notes = ?,
           ${withIcon ? 'icon = ?, ' : ''}updated_at = ?
         WHERE id = ?`,
        [
          input.date,
          input.km,
          input.category,
          input.title,
          input.workshop,
          input.costCents,
          input.notes,
          ...(withIcon ? [input.icon ?? null] : []),
          stamp,
          id,
        ],
      );
      if (result.changes === 0) throw new Error('Questo intervento non esiste più.');
    }

    // Lettura dei km collegata: aggiornata se c'è, altrimenti creata.
    const updated = await tx.runAsync(
      `UPDATE odometer_readings SET date = ?, km = ?, confirmed = ?, updated_at = ?
       WHERE source = 'intervento' AND source_id = ?`,
      [input.date, input.km, params.kmConfirmed ? 1 : 0, stamp, id],
    );
    if (updated.changes === 0) {
      await tx.runAsync(
        `INSERT INTO odometer_readings (id, vehicle_id, date, km, source, source_id, confirmed, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'intervento', ?, ?, ?, ?)`,
        [newId(), params.vehicleId, input.date, input.km, id, params.kmConfirmed ? 1 : 0, stamp, stamp],
      );
    }

    for (const attachmentId of params.removeAttachmentIds) {
      const row = await tx.getFirstAsync<{ file_name: string }>(
        'SELECT file_name FROM attachments WHERE id = ? AND service_record_id = ?',
        [attachmentId, id],
      );
      if (row) {
        removedFileNames.push(row.file_name);
        await tx.runAsync('DELETE FROM attachments WHERE id = ?', [attachmentId]);
      }
    }

    const position = await tx.getFirstAsync<{ next: number }>(
      'SELECT COALESCE(MAX(position), -1) + 1 AS next FROM attachments WHERE service_record_id = ?',
      [id],
    );
    let next = position?.next ?? 0;
    for (const photo of params.addPhotos) {
      await tx.runAsync(
        `INSERT INTO attachments (id, service_record_id, file_name, width, height, size_bytes, position, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [newId(), id, photo.fileName, photo.width, photo.height, photo.sizeBytes, next++, stamp, stamp],
      );
    }

    const count = await tx.getFirstAsync<{ n: number }>(
      'SELECT COUNT(*) AS n FROM attachments WHERE service_record_id = ?',
      [id],
    );
    if ((count?.n ?? 0) > MAX_PHOTOS) {
      throw new Error(`Al massimo ${MAX_PHOTOS} foto per intervento.`);
    }

    for (const documentId of params.removeDocumentIds ?? []) {
      const row = await tx.getFirstAsync<{ file_name: string }>(
        'SELECT file_name FROM service_documents WHERE id = ? AND service_record_id = ?',
        [documentId, id],
      );
      if (row) {
        removedFileNames.push(row.file_name);
        await tx.runAsync('DELETE FROM service_documents WHERE id = ?', [documentId]);
      }
    }
    const docPosition = await tx.getFirstAsync<{ next: number }>(
      'SELECT COALESCE(MAX(position), -1) + 1 AS next FROM service_documents WHERE service_record_id = ?',
      [id],
    );
    let nextDoc = docPosition?.next ?? 0;
    for (const doc of params.addDocuments ?? []) {
      await tx.runAsync(
        `INSERT INTO service_documents (id, service_record_id, file_name, display_name, mime_type, size_bytes, position, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [newId(), id, doc.fileName, doc.displayName, doc.mimeType, doc.sizeBytes, nextDoc++, stamp, stamp],
      );
    }
    const docCount = await tx.getFirstAsync<{ n: number }>(
      'SELECT COUNT(*) AS n FROM service_documents WHERE service_record_id = ?',
      [id],
    );
    if ((docCount?.n ?? 0) > MAX_DOCUMENTS) {
      throw new Error(`Al massimo ${MAX_DOCUMENTS} file per intervento.`);
    }

    const createdPlanIds: string[] = [];
    for (const plan of params.newPlans ?? []) createdPlanIds.push(await insertPlanInTransaction(tx, params.vehicleId, plan));
    await replaceServicePlans(tx, id, params.vehicleId, [...params.planIds, ...createdPlanIds]);
    if (params.tyreDeadlineId) await closeTyreDeadline(tx, params.tyreDeadlineId, input.date);
    for (const type of params.closeDeadlineTypes ?? []) await closeDeadlineByService(tx, params.vehicleId, type, input.date);
  });

  return { id, removedFileNames };
}

/**
 * «Segna come fatta» della revisione o del collaudo del serbatoio GPL (21/12/2026, P82): chiude la
 * scadenza senza importo e crea l'intervento «Revisione» (o «Collaudo serbatoio GPL») con data, km e
 * costo, e la sua lettura dei km, tutto in una transazione. Così il costo conta una volta sola, negli
 * interventi. Restituisce l'id della prossima scadenza, o null.
 */
export async function markDoneWithService(
  db: Db,
  deadline: { id: string; vehicleId: string; type: 'revisione' | 'serbatoio_gpl' },
  done: { doneDate: IsoDate; km: number; kmConfirmed?: boolean; costCents: number | null; nextDueDate: IsoDate | null },
): Promise<string | null> {
  let nextId: string | null = null;
  await db.transaction(async (tx) => {
    nextId = await closeDeadline(tx, deadline.id, { doneDate: done.doneDate, amountCents: null, nextDueDate: done.nextDueDate });
    const id = newId();
    const stamp = nowTimestamp();
    await tx.runAsync(
      `INSERT INTO service_records (id, vehicle_id, date, km, category, title, workshop, cost_cents, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, NULL, ?, NULL, ?, ?)`,
      [id, deadline.vehicleId, done.doneDate, done.km, deadline.type, DEADLINE_JOB_LABELS[deadline.type], done.costCents, stamp, stamp],
    );
    await tx.runAsync(
      `INSERT INTO odometer_readings (id, vehicle_id, date, km, source, source_id, confirmed, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'intervento', ?, ?, ?, ?)`,
      [newId(), deadline.vehicleId, done.doneDate, done.km, id, done.kmConfirmed ? 1 : 0, stamp, stamp],
    );
  });
  return nextId;
}

/**
 * Elimina l'intervento, le sue foto e i suoi file (righe) e la lettura dei km collegata.
 * Restituisce i nomi dei file, da cancellare dal disco.
 */
export async function deleteServiceRecord(db: Db, id: string): Promise<string[]> {
  let fileNames: string[] = [];
  await db.transaction(async (tx) => {
    const rows = await tx.getAllAsync<{ file_name: string }>(
      'SELECT file_name FROM attachments WHERE service_record_id = ?',
      [id],
    );
    const docs = await tx.getAllAsync<{ file_name: string }>(
      'SELECT file_name FROM service_documents WHERE service_record_id = ?',
      [id],
    );
    fileNames = [...rows, ...docs].map((r) => r.file_name);
    await tx.runAsync("DELETE FROM odometer_readings WHERE source = 'intervento' AND source_id = ?", [id]);
    await tx.runAsync('DELETE FROM service_records WHERE id = ?', [id]);
  });
  return fileNames;
}

/** Conteggi per la schermata Informazioni. */
export async function getDataStats(
  db: Db,
): Promise<{
  vehicles: number;
  services: number;
  photos: number;
  photoBytes: number;
  plans: number;
  deadlines: number;
  fuel: number;
}> {
  const row = await db.getFirstAsync<{
    vehicles: number;
    services: number;
    photos: number;
    photo_bytes: number;
    plans: number;
    deadlines: number;
    fuel: number;
  }>(
    `SELECT
       (SELECT COUNT(*) FROM vehicles) AS vehicles,
       (SELECT COUNT(*) FROM service_records) AS services,
       (SELECT COUNT(*) FROM attachments) AS photos,
       (SELECT COALESCE(SUM(size_bytes), 0) FROM attachments) AS photo_bytes,
       (SELECT COUNT(*) FROM maintenance_plans) AS plans,
       (SELECT COUNT(*) FROM admin_deadlines) AS deadlines,
       (SELECT COUNT(*) FROM fuel_entries) AS fuel`,
  );
  return {
    vehicles: row?.vehicles ?? 0,
    services: row?.services ?? 0,
    photos: row?.photos ?? 0,
    photoBytes: row?.photo_bytes ?? 0,
    plans: row?.plans ?? 0,
    deadlines: row?.deadlines ?? 0,
    fuel: row?.fuel ?? 0,
  };
}

