/**
 * Stato del permesso delle notifiche, sempre aggiornato (SPEC.md §6.3):
 * si rilegge quando la schermata torna visibile e quando l'utente torna nell'app
 * dalle impostazioni di Android.
 *
 * activate(): se il permesso si può ancora chiedere mostra la richiesta di Android,
 * altrimenti apre le impostazioni dell'app. Appena concesso, riprogramma tutto.
 */
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { AppState, Linking } from 'react-native';

import { useDb } from '@/db/provider';

import { requestReschedule } from './scheduler';
import { getPermission, requestPermission, type PermissionState } from './system';

export function useNotificationPermission(): {
  permission: PermissionState | null;
  activate: () => Promise<PermissionState | null>;
  reload: () => Promise<void>;
} {
  const db = useDb();
  const [permission, setPermission] = useState<PermissionState | null>(null);

  const reload = useCallback(async () => {
    try {
      setPermission(await getPermission());
    } catch {
      setPermission(null);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload]),
  );

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (status) => {
      if (status === 'active') reload();
    });
    return () => subscription.remove();
  }, [reload]);

  const activate = useCallback(async () => {
    const current = await getPermission();
    if (current === 'negato') {
      await Linking.openSettings();
      return current;
    }
    const next = current === 'concesso' ? current : await requestPermission();
    setPermission(next);
    if (next === 'concesso') await requestReschedule(db).catch(() => undefined);
    return next;
  }, [db]);

  return { permission, activate, reload };
}
