/** Le frasi sul GPL nelle note delle scadenze già salvate (29/12/2026). */
import { createTestDb } from '@/test-utils/node-db';
import { STANDARD_PLANS } from '@/domain/standard-plans';
import type { VehicleInput } from '@/domain/vehicle';

import { prepareDatabase } from '../database';
import { copyPlans, insertStandardPlans, listPlans, updatePlan } from '../plans';
import { createVehicle } from '../vehicles';

jest.mock('../ids', () => {
  let counter = 0;
  return { newId: () => `id-${++counter}` };
});

const VEHICLE: VehicleInput = {
  name: 'Prova', make: 'Fiat', model: 'Prova', year: 2018, fuelType: 'benzina', timingDrive: null,
  hasAdblue: false, plate: null, registrationDate: null, notes: null,
};
const PLUGS = STANDARD_PLANS.filter((p) => p.key === 'candele');

it('nascosta sull\'auto a benzina, presente nella copia su un\'auto a GPL, e torna mettendo il GPL', async () => {
  const db = createTestDb();
  await prepareDatabase(db);
  const options = { initialKm: 50_000, today: '2026-01-01', planKeys: null };
  const petrol = await createVehicle(db, VEHICLE, options);
  const gpl = await createVehicle(db, { ...VEHICLE, fuelType: 'benzina_gpl' }, options);
  await insertStandardPlans(db, petrol, PLUGS);

  const [plan] = await listPlans(db, petrol);
  expect(plan.notes).toBeNull();
  await copyPlans(db, petrol, gpl, [plan.id]);
  expect((await listPlans(db, gpl))[0].notes).toBe(PLUGS[0].note);

  await db.runAsync("UPDATE vehicles SET fuel_type = 'benzina_gpl' WHERE id = ?", [petrol]);
  expect((await listPlans(db, petrol))[0].notes).toBe(PLUGS[0].note);
});

it('salvando la scadenza sull\'auto a benzina la frase nascosta resta; una nota nuova la sostituisce', async () => {
  const db = createTestDb();
  await prepareDatabase(db);
  const car = await createVehicle(db, VEHICLE, { initialKm: 50_000, today: '2026-01-01', planKeys: null });
  await insertStandardPlans(db, car, PLUGS);
  const stored = async () => (await db.getFirstAsync<{ notes: string | null }>('SELECT notes FROM maintenance_plans'))?.notes;

  const [plan] = await listPlans(db, car);
  await updatePlan(db, plan.id, { ...plan, intervalKm: 40_000 });
  expect(await stored()).toBe(PLUGS[0].note);
  await updatePlan(db, plan.id, { ...plan, notes: 'NGK' });
  expect(await stored()).toBe('NGK');
});
