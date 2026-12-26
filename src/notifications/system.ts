/**
 * Collegamento con il sistema di notifiche di Android (expo-notifications), SPEC.md §7.5.
 * Qui c'è solo il "lavoro con il telefono": canale, permesso, programmazione.
 * Quali avvisi mandare e in quali giorni lo decide domain/notifications.ts.
 *
 * Niente allarmi esatti: Android può consegnare con qualche minuto di ritardo ("verso le 9:00").
 */
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';

import { APP_NAME } from '@/domain/app-name';
import { yearRecapText } from '@/domain/notifications';

/** Canale Android "Scadenze", a importanza alta. */
export const CHANNEL_ID = 'scadenze';
/** Identificativo della notifica di prova (le notifiche delle scadenze sono "ag-AAAA-MM-GG"). */
export const TEST_NOTIFICATION_ID = 'ag-prova';

// Anche con l'app aperta la notifica compare in alto e nell'elenco.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

/** Crea (o aggiorna) il canale. Va fatto prima di chiedere il permesso e prima di programmare. */
export async function ensureChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
    name: 'Scadenze',
    description: 'Scadenze, lavori e promemoria dei km',
    importance: AndroidImportance.HIGH,
  });
}

/** concesso; da_chiedere = si può mostrare la richiesta; negato = solo dalle impostazioni di Android. */
export type PermissionState = 'concesso' | 'da_chiedere' | 'negato';

function toState(p: Notifications.NotificationPermissionsStatus): PermissionState {
  if (p.granted) return 'concesso';
  return p.canAskAgain ? 'da_chiedere' : 'negato';
}

export async function getPermission(): Promise<PermissionState> {
  return toState(await Notifications.getPermissionsAsync());
}

export async function requestPermission(): Promise<PermissionState> {
  await ensureChannel();
  return toState(await Notifications.requestPermissionsAsync());
}

function hhmm(date: Date): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

/**
 * Notifica di prova tra `minutes` minuti, con lo stesso meccanismo delle notifiche vere
 * (data e ora precise, canale "Scadenze"). Serve a verificare che arrivi anche ad app chiusa
 * e dopo il riavvio del telefono. Restituisce l'orario previsto.
 */
export async function scheduleTestNotification(
  minutes: number,
  dueForVehicle?: { id: string; name: string },
  kind: 'scadenze' | 'km' | 'anno' = 'scadenze',
): Promise<Date> {
  await ensureChannel();
  const at = new Date(Date.now() + minutes * 60_000);
  await Notifications.scheduleNotificationAsync({
    identifier: TEST_NOTIFICATION_ID,
    content: dueForVehicle && kind === 'anno'
      ? {
          // Uguale all'avviso del 31/12 quando è da solo (v1.6, P79): toccandolo si apre il riepilogo dell'anno.
          title: yearRecapText(at.getFullYear(), [dueForVehicle.name]),
          body: 'Tocca per vederlo.',
          data: { kind: 'anno', vehicleId: dueForVehicle.id, year: at.getFullYear() },
        }
      : dueForVehicle && kind === 'km'
      ? {
          // Come il promemoria dei km da solo (v1.4, P63): toccandolo si apre «Aggiorna km» del veicolo.
          title: `${dueForVehicle.name} · Aggiorna i km (prova)`,
          body: `Era programmata per le ${hhmm(at)}. Toccala: deve aprirsi «Aggiorna km» di ${dueForVehicle.name}.`,
          data: { kind: 'km', vehicleId: dueForVehicle.id },
        }
      : dueForVehicle
      ? {
          // Come una notifica vera delle scadenze: toccandola si apre la scheda Scadenze del veicolo.
          title: `${dueForVehicle.name} · Scadenza di prova`,
          body: `Era programmata per le ${hhmm(at)}. Toccala: deve aprirsi la scheda Scadenze di ${dueForVehicle.name}.`,
          data: { kind: 'scadenze', vehicleId: dueForVehicle.id },
        }
      : {
          title: `${APP_NAME} · notifica di prova`,
          body: `Era programmata per le ${hhmm(at)}. Se la vedi, le notifiche funzionano.`,
          data: { kind: 'prova' },
        },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at, channelId: CHANNEL_ID },
  });
  return at;
}

/** "Invia notifica di prova" (schermata Notifiche): arriva subito, sul canale "Scadenze". */
/** Identificativo della notifica di nuova versione (v1.5, P75): non comincia con "ag-". */
export const UPDATE_NOTIFICATION_ID = 'pitstop-aggiornamento';

/**
 * Notifica «È disponibile PitStop 1.x» (v1.5, SPEC.md P75), mandata dal lavoro ad app chiusa.
 * Nei dati la versione, per aprire la pagina dell'aggiornamento quando la si tocca.
 */
export async function presentUpdateNotification(release: {
  version: string;
  apkUrl: string;
  apkBytes: number;
  notes: readonly string[];
}): Promise<void> {
  await ensureChannel();
  await Notifications.scheduleNotificationAsync({
    identifier: UPDATE_NOTIFICATION_ID,
    content: {
      title: `È disponibile ${APP_NAME} ${release.version.replace(/\.0$/, '')}`,
      body: 'Tocca per vedere le novità e aggiornare.',
      data: { kind: 'aggiornamento', release: { ...release, notes: [...release.notes] } },
    },
    trigger: { channelId: CHANNEL_ID },
  });
}

export async function sendTestNotificationNow(): Promise<void> {
  await ensureChannel();
  await Notifications.scheduleNotificationAsync({
    content: {
      title: `${APP_NAME} · notifica di prova`,
      body: 'Le notifiche funzionano: gli avvisi delle scadenze arriveranno verso le 9:00.',
      data: { kind: 'prova' },
    },
    trigger: { channelId: CHANNEL_ID },
  });
}

export interface ScheduledInfo {
  id: string;
  /** "AAAA-MM-GG" per le notifiche delle scadenze, null per la notifica di prova. */
  date: string | null;
  title: string;
  body: string;
}

/** Le notifiche programmate adesso nel telefono, in ordine di data (la prova per prima). */
export async function listScheduled(): Promise<ScheduledInfo[]> {
  const all = await Notifications.getAllScheduledNotificationsAsync();
  return all
    .map((r) => {
      const match = /^ag-(\d{4}-\d{2}-\d{2})$/.exec(r.identifier);
      return { id: r.identifier, date: match ? match[1] : null, title: r.content.title ?? '', body: r.content.body ?? '' };
    })
    .sort((a, b) => (a.date ?? '').localeCompare(b.date ?? ''));
}
