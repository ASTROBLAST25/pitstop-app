/**
 * Test: cinghia, candele e candelette in «Motore» (SPEC.md §4.2, 26/12/2026), migrazione 16.
 * - Tutto quello che sta in «Candele» e «Distribuzione e cinghie» passa in «Motore», anche i lavori
 *   creati a mano, che tengono la loro icona; le candelette solo se sono ancora in «Impianto diesel».
 * - Un backup vecchio arriva allo stesso risultato.
 */
import { exportData, replaceAllData } from '@/backup/data';
import { categoryInfo, categoryLabel } from '@/domain/service';
import { STANDARD_PLANS } from '@/domain/standard-plans';
import type { VehicleInput } from '@/domain/vehicle';
import { createTestDb } from '@/test-utils/node-db';
import { createOldVehicle } from '@/test-utils/old-vehicle';

import { runMigrations, type Db } from '../database';
import { MIGRATIONS } from '../migrations';

jest.mock('../ids', () => {
  let counter = 0;
  return { newId: () => `id-${++counter}` };
});

const CAR: VehicleInput = {
  name: 'Prova',
  make: 'Fiat',
  model: 'Prova',
  year: 2015,
  fuelType: 'diesel',
  timingDrive: 'cinghia',
  hasAdblue: false,
  plate: null,
  registrationDate: null,
  notes: null,
};

async function v15() {
  const db = createTestDb();
  await db.execAsync('PRAGMA foreign_keys = ON;');
  await runMigrations(db, MIGRATIONS.filter((m) => m.version <= 15));
  const vehicleId = await createOldVehicle(db, CAR, 90_000, '2026-12-10');
  const plan = (id: string, category: string, key: string | null, icon: string | null = null) =>
    db.runAsync(
      `INSERT INTO maintenance_plans (id, vehicle_id, name, category, interval_km, active, template_item_key, position,
         created_at, updated_at, service_slot, icon)
       VALUES (?, ?, ?, ?, 30000, 1, ?, 0, 'x', 'x', 'parte', ?)`,
      [id, vehicleId, id, category, key, icon],
    );
  const record = async (id: string, category: string, planIds: string[], cents: number | null = null) => {
    await db.runAsync(
      `INSERT INTO service_records (id, vehicle_id, date, km, category, title, cost_cents, created_at, updated_at)
       VALUES (?, ?, '2026-06-01', 80000, ?, ?, ?, 'x', 'x')`,
      [id, vehicleId, category, id, cents],
    );
    for (const p of planIds) {
      await db.runAsync("INSERT INTO service_record_plans (service_record_id, plan_id, created_at) VALUES (?, ?, 'x')", [id, p]);
    }
  };
  return { db, vehicleId, plan, record };
}

const plansOf = async (db: Db) =>
  Object.fromEntries(
    (await db.getAllAsync<{ id: string; category: string; icon: string | null }>('SELECT id, category, icon FROM maintenance_plans')).map(
      (r) => [r.id, [r.category, r.icon]],
    ),
  );
const recordsOf = async (db: Db) =>
  Object.fromEntries(
    (await db.getAllAsync<{ id: string; category: string }>('SELECT id, category FROM service_records')).map((r) => [r.id, r.category]),
  );

async function fill({ plan, record }: Awaited<ReturnType<typeof v15>>) {
  await plan('candele', 'candele', 'candele');
  await plan('cinghia', 'distribuzione', 'distribuzione');
  await plan('servizi', 'distribuzione', 'cinghia-servizi');
  await plan('mie-candele', 'candele', null);
  await plan('mia-cinghia', 'distribuzione', null);
  await plan('con-icona', 'candele', null, 'warning');
  await plan('candelette', 'impianto_diesel', 'candelette');
  await plan('candelette-spostate', 'c_mio', 'candelette');
  await plan('candele-spostate', 'freni', 'candele');
  await plan('gasolio', 'impianto_diesel', 'filtro-gasolio');
  await plan('diesel-mio', 'impianto_diesel', null);
  await record('r-candele', 'candele', ['candele'], 8000);
  await record('r-candele-libero', 'candele', [], 5000);
  await record('r-cinghia', 'distribuzione', ['cinghia'], 60000);
  await record('r-candelette', 'impianto_diesel', ['candelette'], 9000);
  await record('r-candelette-gasolio', 'impianto_diesel', ['candelette', 'gasolio'], 4000);
  await record('r-diesel-mio', 'impianto_diesel', ['diesel-mio']);
  await record('r-candelette-mio', 'impianto_diesel', ['candelette', 'diesel-mio']);
  await record('r-diesel-libero', 'impianto_diesel', []);
  await record('r-candelette-spostate', 'impianto_diesel', ['candelette-spostate']);
  await record('r-tagliando', 'tagliando', ['candele']);
}

const PLANS_AFTER = {
  candele: ['olio_filtri', null],
  cinghia: ['olio_filtri', null],
  servizi: ['olio_filtri', null],
  'mie-candele': ['olio_filtri', 'bolt'],
  'mia-cinghia': ['olio_filtri', 'settings'],
  'con-icona': ['olio_filtri', 'warning'],
  candelette: ['olio_filtri', null],
  'candelette-spostate': ['c_mio', null],
  'candele-spostate': ['freni', null],
  gasolio: ['impianto_diesel', null],
  'diesel-mio': ['impianto_diesel', null],
};
const RECORDS_AFTER = {
  'r-candele': 'olio_filtri',
  'r-candele-libero': 'olio_filtri',
  'r-cinghia': 'olio_filtri',
  'r-candelette': 'olio_filtri',
  'r-candelette-gasolio': 'impianto_diesel',
  'r-diesel-mio': 'impianto_diesel',
  'r-candelette-mio': 'impianto_diesel',
  'r-diesel-libero': 'impianto_diesel',
  'r-candelette-spostate': 'impianto_diesel',
  'r-tagliando': 'tagliando',
};

describe('migrazione 16', () => {
  it('sposta lavori e interventi, e i lavori a mano tengono la loro icona', async () => {
    const old = await v15();
    await fill(old);
    await runMigrations(old.db);
    expect(await plansOf(old.db)).toEqual(PLANS_AFTER);
    expect(await recordsOf(old.db)).toEqual(RECORDS_AFTER);
  });

  it("l'icona scelta per il gruppo passa ai suoi lavori; le preferenze dei due gruppi si tolgono", async () => {
    const { db, plan } = await v15();
    await db.runAsync(
      `INSERT INTO builtin_categories (key, icon, color, hidden, updated_at) VALUES
        ('candele', 'electric_bolt', 'pink', 0, 'x'), ('distribuzione', NULL, 'teal', 1, 'x'), ('freni', NULL, 'teal', 0, 'x')`,
    );
    await plan('mie-candele', 'candele', null);
    await plan('mia-cinghia', 'distribuzione', null);
    await runMigrations(db);
    expect(await plansOf(db)).toEqual({ 'mie-candele': ['olio_filtri', 'electric_bolt'], 'mia-cinghia': ['olio_filtri', 'settings'] });
    expect(await db.getAllAsync('SELECT key FROM builtin_categories')).toEqual([{ key: 'freni' }]);
  });

  it('un backup di prima arriva allo stesso risultato, con lo stesso totale dei costi', async () => {
    const old = await v15();
    await fill(old);
    const data = await exportData(old.db);
    const target = createTestDb();
    await target.execAsync('PRAGMA foreign_keys = ON;');
    await runMigrations(target);
    await replaceAllData(target, data, { schemaVersion: 15 }, async () => {
      const scratch = createTestDb();
      return { db: scratch, close: async () => undefined };
    });
    expect(await plansOf(target)).toEqual(PLANS_AFTER);
    expect(await recordsOf(target)).toEqual(RECORDS_AFTER);
    const total = await target.getFirstAsync<{ c: number }>('SELECT SUM(cost_cents) AS c FROM service_records');
    expect(total?.c).toBe(8000 + 5000 + 60000 + 9000 + 4000);
  });
});

describe('gruppi', () => {
  it('le auto nuove hanno i tre lavori in «Motore»; i due gruppi non ci sono più', () => {
    for (const key of ['candele', 'candelette', 'distribuzione']) {
      const category = STANDARD_PLANS.find((p) => p.key === key)?.category;
      expect(categoryLabel(category ?? '')).toBe('Motore');
    }
    expect(categoryInfo('candele').key).toBe('altro');
    expect(categoryInfo('distribuzione').key).toBe('altro');
  });
});
