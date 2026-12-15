/**
 * Test: gruppi «Motore» e «Clima e abitacolo» (v1.5, SPEC.md P73).
 * - La migrazione 13 sposta filtro abitacolo, controllo valvole («punterie» dei vecchi modelli) e
 *   liquido refrigerante, solo se sono ancora nel gruppo di partenza; li seguono gli interventi
 *   collegati solo a quei lavori. Il resto non cambia.
 * - Le auto nuove hanno quei lavori già nei gruppi nuovi.
 */
import { categoryLabel } from '@/domain/service';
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
  name: 'Panda',
  make: 'Fiat',
  model: 'Panda',
  year: 2015,
  fuelType: 'benzina_gpl',
  timingDrive: 'catena',
  hasAdblue: false,
  plate: null,
  registrationDate: null,
  notes: null,
};

async function v12(): Promise<{ db: Db; plan: (id: string, category: string, key: string | null) => Promise<void>; record: (id: string, category: string, planIds: string[]) => Promise<void> }> {
  const db = createTestDb();
  await runMigrations(
    db,
    MIGRATIONS.filter((m) => m.version <= 12),
  );
  const vehicleId = await createOldVehicle(db, CAR, 90_000, '2026-12-10');
  const plan = async (id: string, category: string, key: string | null) => {
    await db.runAsync(
      `INSERT INTO maintenance_plans (id, vehicle_id, name, category, interval_km, interval_months, baseline_date,
         baseline_km, active, template_item_key, notes, position, created_at, updated_at, service_slot)
       VALUES (?, ?, ?, ?, 30000, NULL, NULL, NULL, 1, ?, NULL, 0, 'x', 'x', 'parte')`,
      [id, vehicleId, id, category, key],
    );
  };
  const record = async (id: string, category: string, planIds: string[]) => {
    await db.runAsync(
      `INSERT INTO service_records (id, vehicle_id, date, km, category, title, workshop, cost_cents, notes, created_at, updated_at)
       VALUES (?, ?, '2026-06-01', 80000, ?, ?, NULL, NULL, NULL, 'x', 'x')`,
      [id, vehicleId, category, id],
    );
    for (const planId of planIds) {
      await db.runAsync("INSERT INTO service_record_plans (service_record_id, plan_id, created_at) VALUES (?, ?, 'x')", [id, planId]);
    }
  };
  return { db, plan, record };
}

async function categories(db: Db, table: 'maintenance_plans' | 'service_records'): Promise<Record<string, string>> {
  const rows = await db.getAllAsync<{ id: string; category: string }>(`SELECT id, category FROM ${table} ORDER BY id`);
  return Object.fromEntries(rows.map((r) => [r.id, r.category]));
}

describe('migrazione 13: gruppi «Motore» e «Clima e abitacolo»', () => {
  it('sposta i tre lavori solo se sono ancora nel gruppo di partenza', async () => {
    const { db, plan } = await v12();
    await plan('abitacolo', 'olio_filtri', 'filtro-abitacolo');
    await plan('valvole', 'tagliando', 'valvole');
    await plan('punterie', 'tagliando', 'punterie');
    await plan('refrigerante', 'altro', 'liquido-refrigerante');
    // Spostati dall'utente con «Sposta»: restano dove sono.
    await plan('abitacolo-mio', 'c_clima', 'filtro-abitacolo');
    await plan('refrigerante-mio', 'carrozzeria', 'liquido-refrigerante');
    // Gli altri lavori non cambiano, nemmeno uno dell'utente con lo stesso nome.
    await plan('olio', 'olio_filtri', 'olio');
    await plan('tagliando', 'tagliando', 'tagliando');
    await plan('senza-chiave', 'olio_filtri', null);
    expect(await runMigrations(db)).toEqual({ from: 12, to: MIGRATIONS[MIGRATIONS.length - 1].version });
    expect(await categories(db, 'maintenance_plans')).toEqual({
      abitacolo: 'clima_abitacolo',
      'abitacolo-mio': 'c_clima',
      olio: 'olio_filtri',
      punterie: 'olio_filtri',
      refrigerante: 'olio_filtri',
      'refrigerante-mio': 'carrozzeria',
      'senza-chiave': 'olio_filtri',
      tagliando: 'tagliando',
      valvole: 'olio_filtri',
    });
  });

  it('gli interventi seguono il lavoro solo se sono collegati soltanto a lavori spostati', async () => {
    const { db, plan, record } = await v12();
    await plan('abitacolo', 'olio_filtri', 'filtro-abitacolo');
    await plan('valvole', 'tagliando', 'valvole');
    await plan('refrigerante', 'altro', 'liquido-refrigerante');
    await plan('olio', 'olio_filtri', 'olio');
    await plan('tagliando', 'tagliando', 'tagliando');
    await plan('abitacolo-mio', 'c_clima', 'filtro-abitacolo');
    await record('r-abitacolo', 'olio_filtri', ['abitacolo']);
    await record('r-valvole', 'tagliando', ['valvole']);
    await record('r-refrigerante', 'altro', ['refrigerante']);
    // Con il tagliando o l'olio: restano nel loro gruppo.
    await record('r-tagliando-valvole', 'tagliando', ['tagliando', 'valvole']);
    await record('r-olio-abitacolo', 'olio_filtri', ['olio', 'abitacolo']);
    // Senza lavori collegati, o con il gruppo già cambiato dall'utente: non cambiano.
    await record('r-libero', 'olio_filtri', []);
    await record('r-abitacolo-carrozzeria', 'carrozzeria', ['abitacolo']);
    // Collegato a un lavoro che l'utente aveva spostato: resta.
    await record('r-abitacolo-mio', 'olio_filtri', ['abitacolo-mio']);
    // Il filtro abitacolo e le valvole insieme: gruppi diversi, resta com'era.
    await record('r-misto', 'olio_filtri', ['abitacolo', 'valvole']);
    await runMigrations(db);
    expect(await categories(db, 'service_records')).toEqual({
      'r-abitacolo': 'clima_abitacolo',
      'r-abitacolo-carrozzeria': 'carrozzeria',
      'r-abitacolo-mio': 'olio_filtri',
      'r-libero': 'olio_filtri',
      'r-misto': 'olio_filtri',
      'r-olio-abitacolo': 'olio_filtri',
      'r-refrigerante': 'olio_filtri',
      'r-tagliando-valvole': 'tagliando',
      'r-valvole': 'olio_filtri',
    });
  });

  it('senza dati da spostare non fa niente', async () => {
    const { db } = await v12();
    await runMigrations(db);
    expect(await categories(db, 'maintenance_plans')).toEqual({});
  });
});

describe('gruppi delle auto nuove', () => {
  it('filtro abitacolo in «Clima e abitacolo», valvole e refrigerante in «Motore»', () => {
    const groupOf = (key: string) => STANDARD_PLANS.find((p) => p.key === key)?.category;
    expect(groupOf('filtro-abitacolo')).toBe('clima_abitacolo');
    expect(groupOf('valvole')).toBe('olio_filtri');
    expect(groupOf('liquido-refrigerante')).toBe('olio_filtri');
    expect(categoryLabel('olio_filtri')).toBe('Motore');
    expect(categoryLabel('clima_abitacolo')).toBe('Clima e abitacolo');
  });
});
