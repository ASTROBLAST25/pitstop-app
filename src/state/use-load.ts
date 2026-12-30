/**
 * Legge i dati di una schermata quando è visibile e dopo ogni modifica (dataVersion).
 * `failed`: la lettura non è riuscita; con `retry` si riprova. `load` va fatta con useCallback.
 */
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { useAppState } from './app-state';

export function useLoad<T>(load: () => Promise<T>): { data: T | null; failed: boolean; retry: () => void } {
  const { dataVersion } = useAppState();
  const [data, setData] = useState<T | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      load().then(
        (value) => {
          if (!active) return;
          setData(value);
          setFailed(false);
        },
        () => {
          if (active) setFailed(true);
        },
      );
      return () => {
        active = false;
      };
      // dataVersion: ricarica dopo ogni modifica ai dati; attempt: «Riprova»
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [load, dataVersion, attempt]),
  );

  // Il messaggio sparisce mentre si rilegge: se fallisce ancora ricompare, e si vede che ha provato.
  const retry = () => {
    setFailed(false);
    setData(null);
    setAttempt((n) => n + 1);
  };
  return { data, failed, retry };
}
