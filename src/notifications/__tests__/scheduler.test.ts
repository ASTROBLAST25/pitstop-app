/**
 * Riprogrammazione degli avvisi (SPEC.md §7.5, regola 6; P86): quelli che servono ancora non si
 * cancellano mai, neanche se l'app viene chiusa a metà. Dati inventati, telefono finto.
 */
import * as Notifications from 'expo-notifications';

import type { Db } from '@/db/database';
import { plusDays } from '@/domain/schedule';
import { toIsoDate } from '@/domain/clock';

import { requestReschedule } from '../scheduler';

/** Gli avvisi programmati nel telefono finto: identificativo → testo. */
const mockPhone = new Map<string, string>();
let mockPermission = 'concesso';
let mockPlan: { id: string; date: string; title: string }[] = [];

jest.mock('expo-notifications', () => ({
  SchedulableTriggerInputTypes: { DATE: 'date' },
  getAllScheduledNotificationsAsync: jest.fn(async () => [...mockPhone.keys()].map((identifier) => ({ identifier }))),
  cancelScheduledNotificationAsync: jest.fn(async (id: string) => void mockPhone.delete(id)),
  scheduleNotificationAsync: jest.fn(async (r: { identifier: string; content: { title: string } }) => {
    mockPhone.set(r.identifier, r.content.title);
  }),
}));
jest.mock('../system', () => ({
  CHANNEL_ID: 'scadenze',
  TEST_NOTIFICATION_ID: 'ag-prova',
  ensureChannel: jest.fn(async () => undefined),
  getPermission: jest.fn(async () => mockPermission),
}));
jest.mock('@/db/notification-data', () => ({ loadNotificationVehicles: jest.fn(async () => []) }));
jest.mock('@/db/settings', () => ({ SETTING_KEYS: {}, getSetting: jest.fn(async () => null) }));
jest.mock('@/domain/notifications', () => ({
  planNotifications: jest.fn(() =>
    mockPlan.map((p) => ({ ...p, hour: 9, body: '', lines: [], vehicleId: 'v1', kind: 'scadenze' })),
  ),
}));

const db = {} as Db;
const schedule = jest.mocked(Notifications.scheduleNotificationAsync);
const cancel = jest.mocked(Notifications.cancelScheduledNotificationAsync);

function planned(daysAhead: number, title: string) {
  const date = plusDays(toIsoDate(new Date()), daysAhead);
  return { id: `ag-${date}`, date, title };
}

beforeEach(() => {
  mockPhone.clear();
  mockPermission = 'concesso';
  jest.clearAllMocks();
});

it('cancella solo gli avvisi in più, sostituisce gli altri e lascia la notifica di prova', async () => {
  const [a, b, old] = [planned(5, 'Bollo'), planned(9, 'Revisione'), planned(7, 'Pagata')];
  mockPhone.set(a.id, 'Bollo vecchio').set(b.id, 'Revisione').set(old.id, 'Pagata').set('ag-prova', 'Prova');
  mockPlan = [a, b];

  await expect(requestReschedule(db)).resolves.toEqual({ permitted: true, scheduled: 2 });

  expect(cancel.mock.calls.map(([id]) => id)).toEqual([old.id]);
  expect(Object.fromEntries(mockPhone)).toEqual({ [a.id]: 'Bollo', [b.id]: 'Revisione', 'ag-prova': 'Prova' });
});

it('riprogramma anche gli avvisi uguali: dopo un arresto forzato Android non ha più i loro allarmi', async () => {
  const a = planned(5, 'Bollo');
  mockPhone.set(a.id, 'Bollo');
  mockPlan = [a];
  await requestReschedule(db);
  expect(schedule).toHaveBeenCalledTimes(1);
});

it('se l’app si interrompe a metà, gli avvisi già programmati ci sono ancora tutti', async () => {
  mockPlan = [planned(1, 'Uno'), planned(2, 'Due'), planned(3, 'Tre')];
  for (const p of mockPlan) mockPhone.set(p.id, p.title);
  schedule.mockResolvedValueOnce('ok').mockRejectedValueOnce(new Error('interrotta'));

  await expect(requestReschedule(db)).rejects.toThrow('interrotta');

  expect([...mockPhone.keys()]).toEqual(mockPlan.map((p) => p.id));
});

it('senza permesso: niente avvisi delle scadenze, resta la prova', async () => {
  const a = planned(5, 'Bollo');
  mockPhone.set(a.id, 'Bollo').set('ag-prova', 'Prova');
  mockPlan = [a];
  mockPermission = 'negato';
  await expect(requestReschedule(db)).resolves.toEqual({ permitted: false, scheduled: 0 });
  expect([...mockPhone.keys()]).toEqual(['ag-prova']);
});
