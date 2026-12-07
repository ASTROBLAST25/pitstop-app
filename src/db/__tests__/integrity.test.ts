/**
 * Pulizia delle righe orfane lasciate da cancellazioni fatte con le chiavi esterne spente
 * (src/db/integrity.ts).
 */
import { createTestDb } from '@/test-utils/node-db';

import { prepareDatabase, type Db } from '../database';
import { repairOrphans } from '../integrity';

const T = '2026-12-07T10:00:00.000Z';

async function dbWithTwoVehicles(): Promise<Db> {
  const db = createTestDb();
  await prepareDatabase(db);
  for (const id of ['A', 'B']) {
    await db.runAsync(
      `INSERT INTO vehicles (id, name, make, model, fuel_type, created_at, updated_at) VALUES (?, ?, 'Fiat', 'Punto', 'benzina', ?, ?)`,
      [id, `Auto ${id}`, T, T],
    );
    await db.runAsync(
      `INSERT INTO odometer_readings (id, vehicle_id, date, km, source, created_at, updated_at) VALUES (?, ?, '2026-12-01', 1000, 'iniziale', ?, ?)`,
      [`km-${id}`, id, T, T],
    );
    await db.runAsync(
      `INSERT INTO service_records (id, vehicle_id, date, km, category, title, created_at, updated_at) VALUES (?, ?, '2026-12-01', 1000, 'tagliando', 'Tagliando', ?, ?)`,
      [`int-${id}`, id, T, T],
    );
    await db.runAsync(
      `INSERT INTO attachments (id, service_record_id, file_name, width, height, size_bytes, created_at, updated_at) VALUES (?, ?, ?, 10, 10, 100, ?, ?)`,
      [`foto-${id}`, `int-${id}`, `${id}.jpg`, T, T],
    );
    await db.runAsync(
      `INSERT INTO maintenance_plans (id, vehicle_id, name, category, interval_km, created_at, updated_at) VALUES (?, ?, 'Olio', 'tagliando', 15000, ?, ?)`,
      [`piano-${id}`, id, T, T],
    );
    await db.runAsync('INSERT INTO service_record_plans (service_record_id, plan_id, created_at) VALUES (?, ?, ?)', [
      `int-${id}`,
      `piano-${id}`,
      T,
    ]);
    await db.runAsync(
      `INSERT INTO admin_deadlines (id, vehicle_id, type, due_date, status, created_at, updated_at) VALUES (?, ?, 'bollo', '2026-01-31', 'fatta', ?, ?)`,
      [`bollo-${id}`, id, T, T],
    );
  }
  return db;
}

async function count(db: Db, table: string): Promise<number> {
  return (await db.getFirstAsync<{ n: number }>(`SELECT COUNT(*) AS n FROM "${table}"`))?.n ?? 0;
}

describe('righe orfane', () => {
  test('senza orfani non cambia niente', async () => {
    const db = await dbWithTwoVehicles();
    expect(await repairOrphans(db)).toEqual({ fixed: 0, photoFiles: [] });
    expect(await count(db, 'attachments')).toBe(2);
  });

  test('un veicolo cancellato con le chiavi esterne spente: si tolgono tutti i suoi dati e le sue foto', async () => {
    const db = await dbWithTwoVehicles();
    // Come facevano le transazioni sul telefono prima della correzione.
    await db.execAsync('PRAGMA foreign_keys = OFF');
    await db.runAsync("DELETE FROM vehicles WHERE id = 'B'");
    // Una scadenza di A che punta a una scadenza che non esiste più: il riferimento si svuota.
    await db.runAsync(
      `INSERT INTO admin_deadlines (id, vehicle_id, type, due_date, previous_id, created_at, updated_at)
       VALUES ('bollo-A2', 'A', 'bollo', '2027-01-31', 'sparita', ?, ?)`,
      [T, T],
    );
    await db.execAsync('PRAGMA foreign_keys = ON');
    expect((await db.getAllAsync('PRAGMA foreign_key_check')).length).toBeGreaterThan(0);

    const result = await repairOrphans(db);

    expect(result.photoFiles).toEqual(['B.jpg']);
    expect(result.fixed).toBeGreaterThan(0);
    expect(await db.getAllAsync('PRAGMA foreign_key_check')).toEqual([]);
    // I dati di A restano tutti.
    for (const table of ['odometer_readings', 'service_records', 'attachments', 'maintenance_plans', 'service_record_plans']) {
      expect(await count(db, table)).toBe(1);
    }
    expect(await count(db, 'admin_deadlines')).toBe(2);
    const kept = await db.getFirstAsync<{ previous_id: string | null }>("SELECT previous_id FROM admin_deadlines WHERE id = 'bollo-A2'");
    expect(kept?.previous_id).toBeNull();
    expect(await db.getFirstAsync("SELECT id FROM attachments WHERE file_name = 'A.jpg'")).not.toBeNull();
  });

  test('letture dei km di interventi o rifornimenti che non esistono più', async () => {
    const db = await dbWithTwoVehicles();
    await db.runAsync(
      `INSERT INTO fuel_entries (id, vehicle_id, date, km, fuel, liters_cl, total_cents, created_at, updated_at)
       VALUES ('rif-A', 'A', '2026-12-02', 1100, 'benzina', 3000, 5000, ?, ?)`,
      [T, T],
    );
    const reading = (id: string, source: string, sourceId: string) =>
      db.runAsync(
        `INSERT INTO odometer_readings (id, vehicle_id, date, km, source, source_id, created_at, updated_at)
         VALUES (?, 'A', '2026-12-02', 1100, ?, ?, ?, ?)`,
        [id, source, sourceId, T, T],
      );
    await reading('ok-int', 'intervento', 'int-A');
    await reading('ok-rif', 'rifornimento', 'rif-A');
    await reading('orfana-int', 'intervento', 'sparito');
    await reading('orfana-rif', 'rifornimento', 'sparito');

    expect(await repairOrphans(db)).toEqual({ fixed: 2, photoFiles: [] });
    const ids = (await db.getAllAsync<{ id: string }>("SELECT id FROM odometer_readings WHERE vehicle_id = 'A' ORDER BY id")).map(
      (r) => r.id,
    );
    expect(ids).toEqual(['km-A', 'ok-int', 'ok-rif']);
  });
});
