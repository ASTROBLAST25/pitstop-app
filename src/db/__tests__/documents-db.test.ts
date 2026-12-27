/**
 * Test: file allegati agli interventi (v1.5, SPEC.md P74).
 * - Regole: solo PDF e immagini JPEG/PNG, fino a 10 MB; il nome mostrato è ripulito.
 * - Database: si aggiungono e si tolgono con l'intervento; al massimo 10; eliminando l'intervento
 *   o il veicolo si restituiscono i file da cancellare; la pulizia degli orfani li conosce.
 * - Backup: i file vanno nello ZIP come le foto e tornano con il ripristino; nel riepilogo si
 *   contano a parte dalle foto.
 */
import {
  buildManifest,
  describeBackup,
  exportData,
  LATEST_SCHEMA_VERSION,
  photoFileNames,
  replaceAllData,
  type ScratchDb,
} from '@/backup/data';
import { checkDocument, cleanDisplayName, documentKind, formatFileSize, MAX_DOCUMENT_BYTES } from '@/domain/documents';
import type { ServiceInput } from '@/domain/service';
import type { VehicleInput } from '@/domain/vehicle';
import { createTestDb } from '@/test-utils/node-db';

import { prepareDatabase, type Db } from '../database';
import { repairOrphans } from '../integrity';
import { deleteServiceRecord, listDocuments, listServiceRecords, saveServiceRecord, type NewDocument } from '../services';
import { createVehicle, deleteVehicle } from '../vehicles';

jest.mock('../ids', () => {
  let counter = 0;
  return { newId: () => `id-${++counter}` };
});

const VEHICLE: VehicleInput = {
  name: 'Punto',
  make: 'Fiat',
  model: 'Punto',
  year: 2011,
  fuelType: 'benzina',
  timingDrive: null,
  hasAdblue: false,
  plate: null,
  registrationDate: null,
  notes: null,
};

const SERVICE: ServiceInput = {
  date: '2026-12-01',
  km: 193500,
  category: 'tagliando',
  title: 'Tagliando',
  workshop: null,
  costCents: null,
  notes: null,
};

function doc(n: number): NewDocument {
  return { fileName: `doc-${n}.pdf`, displayName: `Fattura ${n}.pdf`, mimeType: 'application/pdf', sizeBytes: 200_000 };
}

async function setup(): Promise<{ db: Db; vehicleId: string }> {
  const db = createTestDb();
  await prepareDatabase(db);
  const vehicleId = await createVehicle(db, VEHICLE, { initialKm: 193000, today: '2026-11-20', planKeys: null });
  return { db, vehicleId };
}

const save = (db: Db, vehicleId: string, id: string | null, add: NewDocument[], remove: string[] = []) =>
  saveServiceRecord(db, {
    id,
    vehicleId,
    input: SERVICE,
    addPhotos: [],
    removeAttachmentIds: [],
    addDocuments: add,
    removeDocumentIds: remove,
    planIds: [],
  });

describe('regole dei file', () => {
  it('accetta PDF, JPEG e PNG dal tipo o, se il tipo non è chiaro, dal nome', () => {
    expect(documentKind('application/pdf', 'x')).toBe('pdf');
    expect(documentKind('image/jpeg', null)).toBe('jpeg');
    expect(documentKind('image/png', null)).toBe('png');
    expect(documentKind('application/octet-stream', 'Fattura.PDF')).toBe('pdf');
    expect(documentKind(null, 'foto.jpeg')).toBe('jpeg');
    expect(documentKind('application/msword', 'lettera.doc')).toBeNull();
    expect(documentKind('image/gif', 'animazione.gif')).toBeNull();
    expect(documentKind(null, 'senza-estensione')).toBeNull();
  });

  it('fino a 10 MB sì, un byte in più no; tipo sbagliato rifiutato con un messaggio chiaro', () => {
    expect(checkDocument({ mimeType: 'application/pdf', name: 'a.pdf', sizeBytes: MAX_DOCUMENT_BYTES })).toEqual({ ok: true, kind: 'pdf' });
    const big = checkDocument({ mimeType: 'application/pdf', name: 'a.pdf', sizeBytes: MAX_DOCUMENT_BYTES + 1 });
    expect(big).toMatchObject({ ok: false, title: 'File troppo grande' });
    expect(big.ok ? '' : big.message).toContain('10,0 MB');
    expect(checkDocument({ mimeType: 'text/plain', name: 'note.txt', sizeBytes: 10 })).toMatchObject({ ok: false, title: 'File non adatto' });
    // Grandezza sconosciuta: si accetta (il limite lo fa poi il salvataggio in allegati/).
    expect(checkDocument({ mimeType: 'image/png', name: 'a.png', sizeBytes: null })).toEqual({ ok: true, kind: 'png' });
  });

  it('il nome mostrato perde cartelle e caratteri strani; se è lunghissimo si accorcia tenendo l’estensione', () => {
    expect(cleanDisplayName('Download/Fattura officina.pdf', 'pdf')).toBe('Fattura officina.pdf');
    expect(cleanDisplayName('a\u0000b\nc.pdf', 'pdf')).toBe('abc.pdf');
    expect(cleanDisplayName('', 'pdf')).toBe('Documento.pdf');
    expect(cleanDisplayName(null, 'jpeg')).toBe('Immagine.jpg');
    const long = cleanDisplayName(`${'x'.repeat(300)}.pdf`, 'pdf');
    expect(long.length).toBe(120);
    expect(long.endsWith('….pdf')).toBe(true);
  });

  it('grandezze leggibili', () => {
    expect(formatFileSize(500)).toBe('1 KB');
    expect(formatFileSize(180 * 1024)).toBe('180 KB');
    expect(formatFileSize(1.2 * 1024 * 1024)).toBe('1,2 MB');
  });
});

describe('file nel database', () => {
  it('l\'elenco degli interventi conta i file a parte dalle foto (P103)', async () => {
    const { db, vehicleId } = await setup();
    await save(db, vehicleId, null, [doc(1), doc(2)]);
    const [item] = await listServiceRecords(db, vehicleId);
    expect(item).toMatchObject({ photoCount: 0, documentCount: 2 });
  });

  it('si aggiungono e si tolgono con l’intervento; i tolti vanno cancellati dal disco', async () => {
    const { db, vehicleId } = await setup();
    const { id } = await save(db, vehicleId, null, [doc(1), doc(2)]);
    const [first] = await listDocuments(db, id);
    expect(first).toMatchObject({ fileName: 'doc-1.pdf', displayName: 'Fattura 1.pdf', mimeType: 'application/pdf', sizeBytes: 200_000 });
    const result = await save(db, vehicleId, id, [doc(3)], [first.id]);
    expect(result.removedFileNames).toEqual(['doc-1.pdf']);
    expect((await listDocuments(db, id)).map((d) => [d.fileName, d.position])).toEqual([
      ['doc-2.pdf', 1],
      ['doc-3.pdf', 2],
    ]);
  });

  it('salvare senza toccare i file (come fanno i moduli di prima) li lascia', async () => {
    const { db, vehicleId } = await setup();
    const { id } = await save(db, vehicleId, null, [doc(1)]);
    await saveServiceRecord(db, { id, vehicleId, input: { ...SERVICE, title: 'Cambiato' }, addPhotos: [], removeAttachmentIds: [], planIds: [] });
    expect(await listDocuments(db, id)).toHaveLength(1);
  });

  it('oltre 10 file il salvataggio è rifiutato e nulla cambia', async () => {
    const { db, vehicleId } = await setup();
    const { id } = await save(db, vehicleId, null, Array.from({ length: 10 }, (_, i) => doc(i)));
    await expect(save(db, vehicleId, id, [doc(99)])).rejects.toThrow(/10 file/);
    expect(await listDocuments(db, id)).toHaveLength(10);
  });

  it('un file di un altro intervento non si può togliere da qui', async () => {
    const { db, vehicleId } = await setup();
    const a = await save(db, vehicleId, null, [doc(1)]);
    const b = await save(db, vehicleId, null, []);
    const [other] = await listDocuments(db, a.id);
    expect((await save(db, vehicleId, b.id, [], [other.id])).removedFileNames).toEqual([]);
    expect(await listDocuments(db, a.id)).toHaveLength(1);
  });

  it('eliminando l’intervento o il veicolo si restituiscono anche i file', async () => {
    const { db, vehicleId } = await setup();
    const a = await save(db, vehicleId, null, [doc(1)]);
    await saveServiceRecord(db, {
      id: a.id,
      vehicleId,
      input: SERVICE,
      addPhotos: [{ fileName: 'foto-1.jpg', width: 10, height: 10, sizeBytes: 10 }],
      removeAttachmentIds: [],
      planIds: [],
    });
    expect((await deleteServiceRecord(db, a.id)).sort()).toEqual(['doc-1.pdf', 'foto-1.jpg']);
    await save(db, vehicleId, null, [doc(2), doc(3)]);
    expect((await deleteVehicle(db, vehicleId)).sort()).toEqual(['doc-2.pdf', 'doc-3.pdf']);
  });

  it('la pulizia degli orfani cancella i file degli interventi spariti, non quelli ancora usati', async () => {
    const { db, vehicleId } = await setup();
    const kept = await save(db, vehicleId, null, [doc(1)]);
    const gone = await save(db, vehicleId, null, [doc(2)]);
    await db.execAsync('PRAGMA foreign_keys = OFF');
    await db.runAsync('DELETE FROM service_records WHERE id = ?', [gone.id]);
    await db.execAsync('PRAGMA foreign_keys = ON');
    const result = await repairOrphans(db);
    expect(result.photoFiles).toEqual(['doc-2.pdf']);
    expect(await listDocuments(db, kept.id)).toHaveLength(1);
  });
});

describe('file nel backup', () => {
  const openScratch = async (): Promise<ScratchDb> => ({ db: createTestDb(), close: async () => undefined });

  it('vanno nello ZIP come le foto e tornano con il ripristino', async () => {
    const { db, vehicleId } = await setup();
    const { id } = await save(db, vehicleId, null, [doc(1)]);
    const data = await exportData(db);
    expect(photoFileNames(data)).toContain('doc-1.pdf');
    const target = createTestDb();
    await prepareDatabase(target);
    await replaceAllData(target, data, { schemaVersion: LATEST_SCHEMA_VERSION }, openScratch);
    expect(await listDocuments(target, id)).toEqual(await listDocuments(db, id));
  });

  it('nel riepilogo prima del ripristino i file si contano a parte dalle foto', async () => {
    const { db, vehicleId } = await setup();
    await save(db, vehicleId, null, [doc(1), doc(2)]);
    const data = await exportData(db);
    // 5 file in allegati/: 3 foto e 2 file allegati.
    const manifest = buildManifest(data, LATEST_SCHEMA_VERSION, '1.5.0', '2026-12-15T18:30:00.000Z', 5);
    expect(describeBackup(manifest)).toMatch(/: 1 auto, 1 intervento, 3 foto, 2 file\.$/);
    // Un backup di prima (niente tabella dei file): come prima.
    const old = { ...manifest, counts: { vehicles: 1, service_records: 1 } };
    expect(describeBackup(old)).toMatch(/: 1 auto, 1 intervento, 5 foto\.$/);
  });
});
