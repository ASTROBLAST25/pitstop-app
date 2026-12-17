/**
 * Collegamenti tra le notifiche e il resto dell'app (SPEC.md §7.5), usati nella struttura principale.
 *
 * - useNotificationSync: riprogramma tutto all'avvio, dopo ogni modifica dei dati (dataVersion)
 *   e a ogni ritorno in primo piano (così cambia anche il giorno di "oggi").
 * - useNotificationTap: toccando una notifica delle scadenze si apre la scheda Scadenze
 *   del veicolo del primo avviso; il promemoria di backup apre Backup e ripristino; il controllo
 *   del mese (P58) apre la Home; il tuo anno (P79) apre il riepilogo dell'anno.
 */
import * as Notifications from 'expo-notifications';
import { router, useRootNavigationState } from 'expo-router';
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';

import { useDb } from '@/db/provider';
import { parsePendingUpdate } from '@/domain/update';
import { compareVersions } from '@/domain/whats-new';
import { useAppState } from '@/state/app-state';
import { offerRelease } from '@/state/update-check';
import { currentAppVersion } from '@/state/whats-new';

import { requestReschedule, type DueNotificationData } from './scheduler';

function reschedule(db: Parameters<typeof requestReschedule>[0]) {
  requestReschedule(db).catch((error) => console.warn('Notifiche non riprogrammate:', error));
}

export function useNotificationSync(): void {
  const db = useDb();
  const { ready, dataVersion } = useAppState();

  // All'avvio e dopo ogni modifica dei dati.
  useEffect(() => {
    if (ready) reschedule(db);
  }, [db, ready, dataVersion]);

  // A ogni ritorno in primo piano.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (status) => {
      if (status === 'active') reschedule(db);
    });
    return () => subscription.remove();
  }, [db]);
}

function isDueData(data: unknown): data is DueNotificationData {
  const kind = typeof data === 'object' && data !== null ? (data as { kind?: unknown }).kind : null;
  return kind === 'scadenze' || kind === 'backup' || kind === 'controlli' || kind === 'km' || kind === 'anno';
}

export function useNotificationTap(): void {
  const response = Notifications.useLastNotificationResponse();
  const { ready, onboardingDone, selectVehicle } = useAppState();
  const navigationReady = Boolean(useRootNavigationState()?.key);
  const handled = useRef<string | null>(null);

  useEffect(() => {
    if (!response || !ready || !onboardingDone || !navigationReady) return;
    if (response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;
    const key = `${response.notification.request.identifier}@${response.notification.date}`;
    if (handled.current === key) return;
    handled.current = key;
    Notifications.clearLastNotificationResponse();

    const data = response.notification.request.content.data;
    // Notifica di nuova versione (v1.5, P75): la pagina dell'aggiornamento, se è ancora più nuova.
    if (typeof data === 'object' && data !== null && (data as { kind?: unknown }).kind === 'aggiornamento') {
      const release = parsePendingUpdate((data as { release?: unknown }).release);
      if (release && compareVersions(release.version, currentAppVersion()) > 0) {
        offerRelease(release);
        router.navigate('/aggiornamento');
      }
      return;
    }
    if (!isDueData(data)) return; // la notifica di prova apre solo l'app
    if (data.kind === 'backup') {
      router.navigate('/impostazioni/backup');
      return;
    }
    if (data.kind === 'controlli') {
      // Il controllo del mese (v1.1, P58): basta l'avviso, si apre la Home.
      router.navigate('/');
      return;
    }
    if (data.kind === 'anno') {
      // Il tuo anno (v1.6, P79): il riepilogo dell'auto, o di tutti i veicoli se sono più di una.
      const year = typeof data.year === 'number' ? data.year : new Date().getFullYear();
      router.navigate({ pathname: '/anno', params: { anno: String(year), veicolo: data.vehicleId || 'tutti' } });
      return;
    }
    (async () => {
      try {
        await selectVehicle(data.vehicleId);
      } catch {
        // veicolo non più presente: resta quello selezionato
      }
      // Promemoria dei km da solo (v1.4, P63): si apre «Aggiorna km» di quell'auto.
      if (data.kind === 'km') {
        router.navigate('/km');
        return;
      }
      router.navigate('/scadenze');
    })();
  }, [response, ready, onboardingDone, navigationReady, selectVehicle]);
}
