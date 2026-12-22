/** I dati di esempio del tutorial (v1.6, SPEC.md P85) devono reggere in ogni giorno dell'anno. */
import { yearCosts } from '@/domain/costs';
import { consumptionSegments } from '@/domain/fuel';
import { createTestDb } from '@/test-utils/node-db';

import { listCostEntries } from '../costs';
import { prepareDatabase } from '../database';
import { dueLayout, loadVehicleDues } from '../dues';
import { fillWithExampleData } from '../example-data';
import { listFuelEntries } from '../fuel';
import { listServiceRecords } from '../services';
import { listVehicles } from '../vehicles';

jest.mock('../ids', () => {
  let counter = 0;
  return { newId: () => `id-${++counter}` };
});

test.each(['2026-12-22', '2027-01-01', '2028-02-29', '2026-07-15'])('il %s ogni scheda ha qualcosa da mostrare', async (day) => {
  const db = createTestDb();
  await prepareDatabase(db);
  await fillWithExampleData(db, day);

  const vehicles = await listVehicles(db);
  expect(vehicles).toHaveLength(1);
  expect(vehicles[0]).toMatchObject({ name: 'Auto di esempio', plate: null, currentKm: 52_000 });
  const id = vehicles[0].id;

  const dues = await loadVehicleDues(db, id, day);
  const { next, overdue } = dueLayout(dues.grouped);
  expect(next).toMatchObject({ kind: 'scadenza', status: 'in_arrivo', deadline: { type: 'assicurazione', isEstimated: false } });
  expect(overdue).toHaveLength(0);
  expect(dues.incompleteCount).toBe(0);
  expect(dues.kmStale).toBe(false);

  expect(await listServiceRecords(db, id)).toHaveLength(3);
  expect(yearCosts(await listCostEntries(db, id), Number(day.slice(0, 4))).totalCents).toBeGreaterThan(0);
  const segments = consumptionSegments(await listFuelEntries(db, id));
  expect(segments).toHaveLength(5);
});
