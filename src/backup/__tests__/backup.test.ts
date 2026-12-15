/**
 * Test del backup (SPEC.md §9.1, §9.2): ZIP a flusso, andata e ritorno (CA-21),
 * backup non validi (CA-22), migrazione di un backup vecchio (CA-24),
 * impostazioni di questo telefono, impronta dei dati.
 */
import { unzipSync } from 'fflate';

import { createTestDb } from '@/test-utils/node-db';
import { createOldVehicle } from '@/test-utils/old-vehicle';
import { createCustomCategory, listBuiltInCategoryChanges, listCustomCategories, setBuiltInCategoryHidden } from '@/db/categories';
import { getSchemaVersion, prepareDatabase, runMigrations, type Db } from '@/db/database';
import { markDeadlineDone, listOpenDeadlines } from '@/db/deadlines';
import { MIGRATIONS } from '@/db/migrations';
import { saveFuelEntry } from '@/db/fuel';
import { saveServiceRecord } from '@/db/services';
import { getSetting, setSetting, SETTING_KEYS } from '@/db/settings';
import { createVehicle, getVehicle, listVehicles, setVehiclePhoto, updateVehicle } from '@/db/vehicles';
import { proposePlans } from '@/domain/standard-plans';
import type { VehicleInput } from '@/domain/vehicle';

import { openBackupArchive, writeBackupArchive } from '../archive';
import {
  BACKUP_APP_ID,
  BackupError,
  buildManifest,
  dataFingerprint,
  describeBackup,
  exportData,
  LATEST_SCHEMA_VERSION,
  parseData,
  photoFileNames,
  replaceAllData,
  type BackupData,
  type BackupManifest,
  type ScratchDb,
} from '../data';
import { createZipWriter, memorySink, memorySource, readEntryBytes, readZipEntries, ZipFormatError } from '../zip';

jest.mock('@/db/ids', () => {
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
  notes: 'note di prova',
};

/** Byte "casuali" ma ripetibili, per finte foto. */
function fakeJpeg(size: number, seed: number): Uint8Array {
  const out = new Uint8Array(size);
  let x = seed;
  for (let i = 0; i < size; i++) {
    x = (x * 1103515245 + 12345) >>> 0;
    out[i] = x >>> 24;
  }
  return out;
}

async function newDb(): Promise<Db> {
  const db = createTestDb();
  await prepareDatabase(db);
  return db;
}

const openScratch = async (): Promise<ScratchDb> => ({ db: createTestDb(), close: async () => undefined });

/** Database con un po' di tutto: veicolo, modello (piani e scadenze), intervento con 2 foto, rifornimento, scadenza pagata. */
async function populatedDb(): Promise<Db> {
  const db = await newDb();
  const vehicleId = await createVehicle(db, VEHICLE, { initialKm: 193000, today: '2026-11-20', planKeys: proposePlans('benzina_gpl', { timingDrive: null, hasAdblue: false }).map((p) => p.key) });
  await saveServiceRecord(db, {
    id: null,
    vehicleId,
    input: { date: '2026-12-01', km: 193500, category: 'tagliando', title: 'Tagliando', workshop: 'Officina', costCents: 28000, notes: null },
    addPhotos: [
      { fileName: 'foto-a.jpg', width: 2000, height: 1500, sizeBytes: 700_000 },
      { fileName: 'foto-b.jpg', width: 1500, height: 2000, sizeBytes: 0 },
    ],
    removeAttachmentIds: [],
    planIds: [],
  });
  await saveFuelEntry(db, {
    id: null,
    vehicleId,
    input: {
      date: '2026-12-02',
      km: 193600,
      fuel: 'gpl',
      litersCl: 3512,
      totalCents: 2850,
      isFull: false,
      missedPrevious: true,
      station: 'Distributore',
      notes: 'Prova',
    },
  });
  const open = await listOpenDeadlines(db, vehicleId);
  const insurance = open.find((d) => d.type === 'assicurazione');
  if (insurance) {
    await db.runAsync('UPDATE admin_deadlines SET due_date = ? WHERE id = ?', ['2026-12-10', insurance.id]);
    await markDeadlineDone(db, insurance.id, { doneDate: '2026-12-05', amountCents: 41000, nextDueDate: '2027-12-10' });
  }
  await setSetting(db, SETTING_KEYS.selectedVehicleId, vehicleId);
  await setSetting(db, SETTING_KEYS.onboardingDone, true);
  // Impostazioni di questo telefono: non devono finire nel backup.
  await setSetting(db, SETTING_KEYS.driveAccountEmail, 'persona@example.com');
  await setSetting(db, SETTING_KEYS.notificationIntroShown, true);
  return db;
}

async function allRows(db: Db): Promise<Record<string, unknown[]>> {
  const tables = await db.getAllAsync<{ name: string }>(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
  );
  const out: Record<string, unknown[]> = {};
  for (const { name } of tables) out[name] = await db.getAllAsync(`SELECT * FROM "${name}" ORDER BY rowid`);
  return out;
}

async function makeArchive(
  manifest: BackupManifest,
  data: BackupData,
  photos: Record<string, Uint8Array>,
): Promise<Uint8Array> {
  const sink = memorySink();
  let pauses = 0;
  await writeBackupArchive(
    sink,
    manifest,
    data,
    Object.entries(photos).map(([fileName, bytes]) => ({ fileName, source: memorySource(bytes) })),
    async () => {
      pauses++;
    },
  );
  // Una pausa dopo i dati e una dopo ogni foto: l'interfaccia del telefono non resta bloccata.
  expect(pauses).toBe(Object.keys(photos).length + 1);
  return sink.bytes();
}

describe('ZIP a flusso', () => {
  test('testo compresso e file non compressi tornano identici; lo ZIP è leggibile anche da altri programmi', () => {
    const big = fakeJpeg(1_300_000, 7); // più pezzi da 512 KB
    const empty = new Uint8Array(0);
    const sink = memorySink();
    const zip = createZipWriter(sink);
    zip.addText('a.json', '{"ciao":"è così"}');
    zip.addStored('allegati/big.jpg', memorySource(big));
    zip.addStored('allegati/vuota.jpg', memorySource(empty));
    zip.finish();
    const bytes = sink.bytes();

    const source = memorySource(bytes);
    const entries = readZipEntries(source);
    expect(entries.map((e) => e.name)).toEqual(['a.json', 'allegati/big.jpg', 'allegati/vuota.jpg']);
    expect(new TextDecoder().decode(readEntryBytes(source, entries[0]))).toBe('{"ciao":"è così"}');
    expect(readEntryBytes(source, entries[1])).toEqual(big);
    expect(entries[1].method).toBe(0);
    expect(readEntryBytes(source, entries[2]).length).toBe(0);

    // Lo stesso file letto da un lettore ZIP indipendente (es. quello del PC).
    const other = unzipSync(bytes);
    expect(other['allegati/big.jpg']).toEqual(big);
  });

  test('un file che non è uno ZIP viene rifiutato', () => {
    expect(() => readZipEntries(memorySource(fakeJpeg(5000, 3)))).toThrow(ZipFormatError);
    expect(() => readZipEntries(memorySource(new Uint8Array(10)))).toThrow(ZipFormatError);
  });

  test('una foto danneggiata viene riconosciuta', () => {
    const photo = fakeJpeg(10_000, 5);
    const sink = memorySink();
    const zip = createZipWriter(sink);
    zip.addStored('allegati/x.jpg', memorySource(photo));
    zip.finish();
    const bytes = sink.bytes();
    const entry = readZipEntries(memorySource(bytes))[0];
    bytes[entry.headerOffset + 30 + 'allegati/x.jpg'.length + 100] ^= 0xff;
    expect(() => readEntryBytes(memorySource(bytes), entry)).toThrow(ZipFormatError);
  });
});

describe('backup: andata e ritorno (CA-21)', () => {
  test('esportare e importare in un database vuoto restituisce gli stessi record e foto identiche', async () => {
    const source = await populatedDb();
    const data = await exportData(source);
    const photos = { 'foto-a.jpg': fakeJpeg(700_000, 11), 'foto-b.jpg': new Uint8Array(0) };
    expect(photoFileNames(data).sort()).toEqual(['foto-a.jpg', 'foto-b.jpg']);
    // Dalla v1.4 (P62) anche la foto dell'auto.
    const withCar = { ...data, tables: { ...data.tables, vehicles: data.tables.vehicles.map((r, i) => (i === 0 ? { ...r, photo_file: 'auto.jpg' } : r)) } };
    expect(photoFileNames(withCar).sort()).toEqual(['auto.jpg', 'foto-a.jpg', 'foto-b.jpg']);
    const manifest = buildManifest(data, await getSchemaVersion(source), '1.0.0', '2026-12-07T17:30:00.000Z', 2);
    const zip = await makeArchive(manifest, data, photos);

    const opened = openBackupArchive(memorySource(zip));
    expect(opened.manifest).toEqual(manifest);
    const target = await newDb();
    await replaceAllData(target, opened.readData(), opened.manifest, openScratch);

    const before = await allRows(source);
    const after = await allRows(target);
    // Le impostazioni di questo telefono non viaggiano: si confronta il resto.
    const portable = (rows: unknown[]) =>
      (rows as { key: string }[]).filter((r) => r.key !== SETTING_KEYS.driveAccountEmail && r.key !== SETTING_KEYS.notificationIntroShown);
    expect({ ...after, settings: portable(after.settings) }).toEqual({ ...before, settings: portable(before.settings) });
    expect(after.vehicles.length).toBe(1);
    expect(after.maintenance_plans.length).toBeGreaterThan(0);
    expect(after.attachments.length).toBe(2);
    expect((after.admin_deadlines as { previous_id: string | null }[]).some((d) => d.previous_id !== null)).toBe(true);

    for (const [name, bytes] of Object.entries(photos)) {
      const entry = opened.photos.get(name);
      expect(entry).toBeDefined();
      expect(readEntryBytes(memorySource(zip), entry!)).toEqual(bytes);
    }
  });

  test('il manifest conta righe e foto; il riepilogo è leggibile', async () => {
    const db = await populatedDb();
    const data = await exportData(db);
    const manifest = buildManifest(data, 3, '1.0.0', '2026-12-01T17:30:00.000Z', 30);
    expect(manifest.app).toBe(BACKUP_APP_ID);
    expect(manifest.counts.vehicles).toBe(1);
    expect(manifest.counts.service_records).toBe(1);
    expect(manifest.counts.fuel_entries).toBe(1);
    expect(describeBackup(manifest)).toMatch(
      /^Backup del 01\/12\/2026 \d\d:30: 1 veicolo, 1 intervento, 1 rifornimento, 30 foto\.$/,
    );
    // Backup di prima dei rifornimenti: niente "0 rifornimenti".
    const old = { ...manifest, counts: { ...manifest.counts, fuel_entries: 0 } };
    expect(describeBackup(old)).toMatch(/: 1 veicolo, 1 intervento, 30 foto\.$/);
  });
});

describe("foto dell'auto (v1.4, P62)", () => {
  test("va nel backup e il ripristino la rimette all'auto", async () => {
    const source = await populatedDb();
    const [car] = await listVehicles(source);
    await setVehiclePhoto(source, car.id, 'auto.jpg');
    const data = await exportData(source);
    expect(photoFileNames(data)).toContain('auto.jpg');
    const target = await newDb();
    await replaceAllData(target, data, { schemaVersion: LATEST_SCHEMA_VERSION }, openScratch);
    expect((await getVehicle(target, car.id))?.photoFile).toBe('auto.jpg');
  });
});

describe('impostazioni di questo telefono', () => {
  test('non entrano nel backup e il ripristino le conserva', async () => {
    const source = await populatedDb();
    await setSetting(source, SETTING_KEYS.themePreference, 'chiaro');
    await setSetting(source, SETTING_KEYS.reportFolderUri, 'content://cartella-report');
    const data = await exportData(source);
    const keys = data.tables.settings.map((r) => r.key);
    expect(keys).toContain(SETTING_KEYS.onboardingDone);
    expect(keys).not.toContain(SETTING_KEYS.driveAccountEmail);
    expect(keys).not.toContain(SETTING_KEYS.notificationIntroShown);
    expect(keys).not.toContain(SETTING_KEYS.themePreference);
    expect(keys).not.toContain(SETTING_KEYS.reportFolderUri);

    const target = await newDb();
    await setSetting(target, SETTING_KEYS.driveAccountEmail, 'altra@example.com');
    await setSetting(target, SETTING_KEYS.driveFolderId, 'cartella-123');
    await setSetting(target, SETTING_KEYS.selectedVehicleId, 'vecchio');
    await setSetting(target, SETTING_KEYS.themePreference, 'scuro');
    await setSetting(target, SETTING_KEYS.reportFolderUri, 'content://cartella-di-questo-telefono');
    await replaceAllData(target, data, { schemaVersion: LATEST_SCHEMA_VERSION }, openScratch);

    expect(await getSetting(target, SETTING_KEYS.driveAccountEmail)).toBe('altra@example.com');
    expect(await getSetting(target, SETTING_KEYS.driveFolderId)).toBe('cartella-123');
    expect(await getSetting(target, SETTING_KEYS.onboardingDone)).toBe(true);
    expect(await getSetting(target, SETTING_KEYS.selectedVehicleId)).not.toBe('vecchio');
    expect(await getSetting(target, SETTING_KEYS.notificationIntroShown)).toBeNull();
    // Il tema scelto su questo telefono resta (P33).
    expect(await getSetting(target, SETTING_KEYS.themePreference)).toBe('scuro');
    // Anche la cartella dei report PDF resta quella di questo telefono.
    expect(await getSetting(target, SETTING_KEYS.reportFolderUri)).toBe('content://cartella-di-questo-telefono');
  });
});

describe('backup non validi (CA-22): rifiutati, il database resta com’era', () => {
  async function expectRejected(bytes: Uint8Array, message: RegExp) {
    const db = await populatedDb();
    const before = await allRows(db);
    expect(() => openBackupArchive(memorySource(bytes))).toThrow(message);
    expect(await allRows(db)).toEqual(before);
  }

  test('file non ZIP', async () => {
    await expectRejected(fakeJpeg(3000, 1), /non è un backup di PitStop/);
  });

  test('ZIP senza manifest', async () => {
    const sink = memorySink();
    const zip = createZipWriter(sink);
    zip.addText('data.json', '{"tables":{}}');
    zip.finish();
    await expectRejected(sink.bytes(), /non è un backup di PitStop/);
  });

  test("manifest di un'altra app", async () => {
    const manifest = { ...buildManifest({ tables: {} }, 3, '1.0.0', '2026-12-07T10:00:00Z', 0), app: 'com.altra.app' };
    await expectRejected(await makeArchive(manifest, { tables: {} }, {}), /un'altra app/);
  });

  test('struttura più nuova', async () => {
    const manifest = buildManifest({ tables: {} }, LATEST_SCHEMA_VERSION + 1, '9.9.9', '2026-12-07T10:00:00Z', 0);
    await expectRejected(await makeArchive(manifest, { tables: {} }, {}), /Aggiorna l'app/);
  });

  test('dati con riferimenti rotti: il ripristino fallisce senza cambiare nulla', async () => {
    const db = await populatedDb();
    const before = await allRows(db);
    const data: BackupData = {
      tables: {
        odometer_readings: [
          { id: 'r1', vehicle_id: 'non-esiste', date: '2026-01-01', km: 10, source: 'manuale', source_id: null, created_at: 'x', updated_at: 'x' },
        ],
      },
    };
    await expect(replaceAllData(db, data, { schemaVersion: LATEST_SCHEMA_VERSION }, openScratch)).rejects.toThrow();
    expect(await allRows(db)).toEqual(before);
  });

  test('colonne sconosciute: rifiutate', async () => {
    const db = await populatedDb();
    const data: BackupData = { tables: { vehicles: [{ id: 'v', nome_strano: 'x' }] } };
    await expect(replaceAllData(db, data, { schemaVersion: LATEST_SCHEMA_VERSION }, openScratch)).rejects.toThrow(BackupError);
  });
});

describe('migrazione di un backup vecchio (CA-24)', () => {
  test('un backup con struttura 2 viene portato alla struttura attuale senza perdere dati', async () => {
    // Database "vecchio": solo le migrazioni 1 e 2 (veicoli, letture km, interventi, foto).
    const old = createTestDb();
    await old.execAsync('PRAGMA foreign_keys = ON;');
    await runMigrations(old, MIGRATIONS.filter((m) => m.version <= 2));
    const vehicleId = await createOldVehicle(old, VEHICLE, 150000, '2025-05-01');
    // Scritto a mano: il codice di oggi userebbe tabelle che la struttura 2 non ha.
    await old.runAsync(
      `INSERT INTO service_records (id, vehicle_id, date, km, category, title, workshop, cost_cents, notes, created_at, updated_at)
       VALUES ('s1', ?, '2025-06-01', 151000, 'olio_filtri', 'Cambio olio', NULL, 9000, NULL, 'x', 'x')`,
      [vehicleId],
    );
    await setSetting(old, SETTING_KEYS.onboardingDone, true);
    const data = await exportData(old);
    expect(Object.keys(data.tables)).not.toContain('maintenance_plans');

    const target = await populatedDb();
    await replaceAllData(target, data, { schemaVersion: 2 }, openScratch);

    const vehicles = await target.getAllAsync<{ id: string; name: string }>('SELECT id, name FROM vehicles');
    expect(vehicles).toEqual([{ id: vehicleId, name: 'Punto' }]);
    const services = await target.getAllAsync<{ title: string }>('SELECT title FROM service_records');
    expect(services).toEqual([{ title: 'Cambio olio' }]);
    expect(await target.getAllAsync('SELECT * FROM maintenance_plans')).toEqual([]);
    expect(await getSchemaVersion(target)).toBe(LATEST_SCHEMA_VERSION);
  });

  test('un backup con struttura 4 (prima del cambio gomme) conserva le scadenze e i collegamenti', async () => {
    const old = createTestDb();
    await old.execAsync('PRAGMA foreign_keys = ON;');
    await runMigrations(old, MIGRATIONS.filter((m) => m.version <= 4));
    const vehicleId = await createOldVehicle(old, VEHICLE, 150000, '2025-05-01');
    await old.runAsync(
      `INSERT INTO admin_deadlines (id, vehicle_id, type, title, due_date, recurrence_months, is_estimated, status,
         done_date, amount_cents, previous_id, notes, created_at, updated_at) VALUES
         ('d1', ?, 'bollo', NULL, '2026-01-31', 12, 0, 'fatta', '2026-01-20', 21500, NULL, NULL, 'x', 'x'),
         ('d2', ?, 'bollo', NULL, '2027-01-31', 12, 0, 'aperta', NULL, NULL, 'd1', NULL, 'x', 'x')`,
      [vehicleId, vehicleId],
    );
    const data = await exportData(old);

    const target = await populatedDb();
    await replaceAllData(target, data, { schemaVersion: 4 }, openScratch);

    const rows = await target.getAllAsync<{ id: string; status: string; previous_id: string | null }>(
      'SELECT id, status, previous_id FROM admin_deadlines ORDER BY id',
    );
    expect(rows).toEqual([
      { id: 'd1', status: 'fatta', previous_id: null },
      { id: 'd2', status: 'aperta', previous_id: 'd1' },
    ]);
    expect(await getSchemaVersion(target)).toBe(LATEST_SCHEMA_VERSION);
  });

  test('un backup con struttura 5 (prima delle categorie tue) si ripristina senza categorie tue', async () => {
    const old = createTestDb();
    await old.execAsync('PRAGMA foreign_keys = ON;');
    await runMigrations(old, MIGRATIONS.filter((m) => m.version <= 5));
    const vehicleId = await createOldVehicle(old, VEHICLE, 150000, '2025-05-01');
    await old.runAsync(
      `INSERT INTO service_records (id, vehicle_id, date, km, category, title, workshop, cost_cents, notes, created_at, updated_at)
       VALUES ('s1', ?, '2025-06-01', 151000, 'gomme', 'Gomme nuove', NULL, 40000, NULL, 'x', 'x')`,
      [vehicleId],
    );
    const data = await exportData(old);
    expect(Object.keys(data.tables)).not.toContain('custom_categories');

    // Il telefono ha già una categoria sua: il ripristino sostituisce tutto, anche quella.
    const target = await populatedDb();
    await createCustomCategory(target, { name: 'Lavaggio', icon: 'local_car_wash', color: null });
    await replaceAllData(target, data, { schemaVersion: 5 }, openScratch);

    expect(await listCustomCategories(target)).toEqual([]);
    expect(await target.getAllAsync('SELECT category FROM service_records')).toEqual([{ category: 'gomme' }]);
    expect(await getSchemaVersion(target)).toBe(LATEST_SCHEMA_VERSION);
  });
});

describe('categorie tue nel backup (v1.1)', () => {
  test('viaggiano con i dati: categoria e interventi che la usano', async () => {
    const source = await populatedDb();
    const key = await createCustomCategory(source, { name: 'Lavaggio', icon: 'local_car_wash', color: null });
    const vehicle = await source.getFirstAsync<{ id: string }>('SELECT id FROM vehicles');
    await saveServiceRecord(source, {
      id: null,
      vehicleId: vehicle?.id ?? '',
      input: { date: '2026-12-03', km: 193700, category: key, title: 'Lavaggio a mano', workshop: null, costCents: 1500, notes: null },
      addPhotos: [],
      removeAttachmentIds: [],
      planIds: [],
    });
    const data = await exportData(source);
    expect(data.tables.custom_categories).toHaveLength(1);

    const target = await newDb();
    await replaceAllData(target, data, { schemaVersion: LATEST_SCHEMA_VERSION }, openScratch);
    expect((await listCustomCategories(target)).map((c) => [c.id, c.name, c.icon])).toEqual([[key, 'Lavaggio', 'local_car_wash']]);
    expect(await target.getAllAsync('SELECT title FROM service_records WHERE category = ?', [key])).toEqual([
      { title: 'Lavaggio a mano' },
    ]);
  });
});

describe('colori e categorie pronte nel backup (v1.1, migrazione 7)', () => {
  test('un backup della versione 6 con una categoria tua torna con la categoria grigia', async () => {
    const old = createTestDb();
    await runMigrations(old, MIGRATIONS.filter((m) => m.version <= 6));
    await old.runAsync(
      "INSERT INTO custom_categories (id, name, icon, created_at, updated_at) VALUES ('c_1', 'Lavaggio', 'local_car_wash', 'x', 'x')",
    );
    const data = await exportData(old);
    expect(Object.keys(data.tables)).not.toContain('builtin_categories');

    const target = await populatedDb();
    await replaceAllData(target, data, { schemaVersion: 6 }, openScratch);
    expect((await listCustomCategories(target)).map((c) => [c.id, c.name, c.color])).toEqual([['c_1', 'Lavaggio', null]]);
    expect(await listBuiltInCategoryChanges(target)).toEqual([]);
    expect(await getSchemaVersion(target)).toBe(LATEST_SCHEMA_VERSION);
  });

  test('colori e categorie nascoste viaggiano con i dati e fanno partire il backup automatico', async () => {
    const source = await populatedDb();
    const before = await dataFingerprint(source);
    await setBuiltInCategoryHidden(source, 'impianto_gpl', true);
    expect(await dataFingerprint(source)).not.toBe(before);
    await createCustomCategory(source, { name: 'Lavaggio', icon: 'local_car_wash', color: 'teal' });

    const target = await newDb();
    await replaceAllData(target, await exportData(source), { schemaVersion: LATEST_SCHEMA_VERSION }, openScratch);
    expect((await listCustomCategories(target)).map((c) => c.color)).toEqual(['teal']);
    expect(await listBuiltInCategoryChanges(target)).toEqual([{ key: 'impianto_gpl', icon: null, color: null, hidden: true }]);
  });
});

describe('impronta dei dati (backup automatico)', () => {
  test('cambia se cambiano i dati, non se cambia solo un’impostazione', async () => {
    const db = await populatedDb();
    const vehicle = await db.getFirstAsync<{ id: string }>('SELECT id FROM vehicles');
    const first = await dataFingerprint(db);
    await setSetting(db, SETTING_KEYS.selectedVehicleId, 'altro');
    expect(await dataFingerprint(db)).toBe(first);

    jest.useFakeTimers().setSystemTime(new Date('2027-01-01T10:00:00Z'));
    try {
      await updateVehicle(db, vehicle!.id, { ...VEHICLE, name: 'Puntina' });
    } finally {
      jest.useRealTimers();
    }
    const second = await dataFingerprint(db);
    expect(second).not.toBe(first);

    await db.runAsync('DELETE FROM attachments WHERE file_name = ?', ['foto-b.jpg']);
    expect(await dataFingerprint(db)).not.toBe(second);
  });
});

describe('nomi dei file nei dati del backup (test di sicurezza del 15/12/2026)', () => {
  const withName = (table: string, column: string, name: string) =>
    JSON.stringify({ tables: { [table]: [{ id: 'a', [column]: name }] } });

  it('i nomi creati dall’app passano', () => {
    expect(() => parseData(withName('attachments', 'file_name', '6f1c2a40-1b2c-4d5e-8f90-0123456789ab.jpg'))).not.toThrow();
    expect(() => parseData(withName('service_documents', 'file_name', '6f1c2a40-1b2c-4d5e-8f90-0123456789ab.pdf'))).not.toThrow();
    expect(() => parseData(JSON.stringify({ tables: { vehicles: [{ id: 'v', photo_file: null }] } }))).not.toThrow();
  });

  it('un nome con cartelle o caratteri strani rende il backup danneggiato', () => {
    for (const [table, column, name] of [
      ['attachments', 'file_name', '../garage.db'],
      ['service_documents', 'file_name', 'SQLite/garage.db'],
      ['vehicles', 'photo_file', '..'],
      ['vehicles', 'photo_file', 'foto auto.jpg'],
    ]) {
      expect(() => parseData(withName(table, column, name))).toThrow(BackupError);
      expect(() => parseData(withName(table, column, name))).toThrow('contiene nomi di file non validi');
    }
  });
});
