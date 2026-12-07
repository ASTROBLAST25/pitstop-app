/**
 * Collegamenti del backup con il resto dell'app, usati nella struttura principale:
 * - useAutoDriveBackup: backup automatico su Drive all'avvio e a ogni ritorno in primo piano
 *   (SPEC.md §9.4), in sottofondo, senza bloccare l'uso;
 * - useStartupNotice: mostra una volta il messaggio di un ripristino interrotto (SPEC.md §9.2).
 */
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { notify } from '@/components/confirm';
import { takeStartupNotice, useDb } from '@/db/provider';
import { requestReschedule } from '@/notifications/scheduler';
import { useAppState } from '@/state/app-state';

import { maybeAutoBackup } from './service';

export function useAutoDriveBackup(): void {
  const db = useDb();
  const { ready, onboardingDone } = useAppState();

  useEffect(() => {
    if (!ready || !onboardingDone) return;
    const run = () => {
      maybeAutoBackup(db)
        .then((done) => {
          // Con un backup nuovo il promemoria di backup si sposta in avanti.
          if (done) return requestReschedule(db);
        })
        .catch(() => undefined);
    };
    run();
    const subscription = AppState.addEventListener('change', (status) => {
      if (status === 'active') run();
    });
    return () => subscription.remove();
  }, [db, ready, onboardingDone]);
}

export function useStartupNotice(): void {
  const { ready } = useAppState();
  useEffect(() => {
    if (!ready) return;
    const notice = takeStartupNotice();
    if (notice) notify('Ripristino', notice);
  }, [ready]);
}
