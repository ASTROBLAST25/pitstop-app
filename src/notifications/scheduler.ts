/**
 * Riprogrammazione completa delle notifiche delle scadenze (SPEC.md §7.5, regola 6).
 *
 * Gli avvisi si calcolano da zero all'avvio, a ogni ritorno in primo piano, dopo ogni modifica dei
 * dati e quando l'utente concede il permesso. Con gli stessi dati e la stessa data il risultato è
 * identico. Si cancellano solo quelli che non servono più; gli altri si riprogrammano con lo stesso
 * identificativo, che sostituisce il vecchio sul posto: così, se Android chiude l'app a metà, gli
 * avvisi già programmati restano (22/12/2026, P86).
 *
 * Si riprogrammano TUTTI, anche quelli uguali a prima: dopo un arresto forzato Android perde gli
 * allarmi, ma getAllScheduledNotificationsAsync li elenca ancora. Saltarli vorrebbe dire non riaverli.
 *
 * Una sola riprogrammazione alla volta: se ne arriva una richiesta mentre un'altra è in corso,
 * se ne fa ancora UNA alla fine, con i dati più recenti.
 *
 * "Adesso" è l'orologio vero del telefono (now()), mai la data simulata degli strumenti sviluppatore.
 */
import * as Notifications from 'expo-notifications';

import type { Db } from '@/db/database';
import { loadNotificationVehicles } from '@/db/notification-data';
import { getSetting, SETTING_KEYS } from '@/db/settings';
import { fromIsoDate, now } from '@/domain/clock';
import { planNotifications, type PlannedNotification } from '@/domain/notifications';

import { CHANNEL_ID, ensureChannel, getPermission, TEST_NOTIFICATION_ID } from './system';

/** Dati allegati a ogni notifica: servono quando la si tocca. */
export interface DueNotificationData {
  /**
   * 'scadenze': apre le Scadenze del veicolo; 'backup': apre Backup e ripristino; 'controlli': apre la Home;
   * 'anno' (v1.6): il riepilogo dell'anno `year` del veicolo (vehicleId vuoto = tutti i veicoli).
   */
  kind: 'scadenze' | 'backup' | 'controlli' | 'km' | 'anno';
  vehicleId: string;
  year?: number;
}

export interface RescheduleResult {
  /** false se le notifiche non sono consentite: in quel caso non si programma nulla. */
  permitted: boolean;
  scheduled: number;
}

function triggerDate(n: PlannedNotification): Date {
  const day = fromIsoDate(n.date);
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), n.hour, 0, 0, 0);
}

/** Cancella le notifiche delle scadenze già programmate, tranne quelle in `keep` (la notifica di prova resta). */
async function cancelDueNotifications(keep: ReadonlySet<string> = new Set()): Promise<void> {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(
    scheduled
      .filter((s) => s.identifier !== TEST_NOTIFICATION_ID && !keep.has(s.identifier))
      .map((s) => Notifications.cancelScheduledNotificationAsync(s.identifier)),
  );
}

async function rescheduleNow(db: Db): Promise<RescheduleResult> {
  await ensureChannel();
  if ((await getPermission()) !== 'concesso') {
    await cancelDueNotifications();
    return { permitted: false, scheduled: 0 };
  }

  const instant = now();
  const backup = {
    lastBackupAt: await getSetting<string>(db, SETTING_KEYS.lastBackupAt),
    firstLaunchDoneAt: await getSetting<string>(db, SETTING_KEYS.firstLaunchDoneAt),
  };
  const monthlyCheck = (await getSetting<boolean>(db, SETTING_KEYS.monthlyCheck)) === true;
  const kmReminders = (await getSetting<boolean>(db, SETTING_KEYS.kmReminder)) !== false;
  const yearRecap = (await getSetting<boolean>(db, SETTING_KEYS.yearRecap)) !== false;
  const planned = planNotifications(
    await loadNotificationVehicles(db),
    instant,
    backup,
    monthlyCheck,
    kmReminders,
    yearRecap,
  )
    .map((n) => ({ n, date: triggerDate(n) }))
    .filter(({ date }) => date.getTime() > instant.getTime()); // sicurezza: mai nel passato
  // Prima quelli superati (per esempio una scadenza appena segnata come pagata), poi gli altri dal più vicino.
  await cancelDueNotifications(new Set(planned.map(({ n }) => n.id)));
  for (const { n, date } of planned) {
    const data: DueNotificationData = { kind: n.kind, vehicleId: n.vehicleId };
    if (n.kind === 'anno') data.year = Number(n.date.slice(0, 4));
    await Notifications.scheduleNotificationAsync({
      identifier: n.id,
      content: { title: n.title, body: n.body, data: { ...data } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date, channelId: CHANNEL_ID },
    });
  }
  return { permitted: true, scheduled: planned.length };
}

let running: Promise<RescheduleResult> | null = null;
let again = false;

/**
 * Chiede una riprogrammazione completa. Le richieste che arrivano mentre una è in corso
 * vengono unite in un'unica riprogrammazione successiva.
 */
export function requestReschedule(db: Db): Promise<RescheduleResult> {
  if (running) {
    again = true;
    return running;
  }
  const run = async (): Promise<RescheduleResult> => {
    let result: RescheduleResult;
    do {
      again = false;
      result = await rescheduleNow(db);
    } while (again);
    return result;
  };
  running = run().finally(() => {
    running = null;
  });
  return running;
}
