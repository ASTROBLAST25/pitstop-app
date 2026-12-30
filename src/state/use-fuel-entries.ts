/**
 * I rifornimenti di un veicolo per le schermate che li mostrano (Rifornimenti, «Consumi», «Prezzo al
 * litro»): si caricano quando la schermata è visibile e dopo ogni modifica ai dati (dataVersion).
 * `failed`: la lettura non è riuscita; con `retry` si riprova.
 */
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { listFuelEntries } from '@/db/fuel';
import { useDb } from '@/db/provider';
import type { FuelEntry } from '@/domain/fuel';

import { useAppState } from './app-state';

export function useFuelEntries(vehicleId: string | null): { entries: FuelEntry[] | null; failed: boolean; retry: () => void } {
  const db = useDb();
  const { dataVersion } = useAppState();
  const [entries, setEntries] = useState<FuelEntry[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      if (vehicleId) {
        listFuelEntries(db, vehicleId).then(
          (list) => {
            if (!active) return;
            setEntries(list);
            setFailed(false);
          },
          () => {
            if (active) setFailed(true);
          },
        );
      } else {
        setEntries([]);
        setFailed(false);
      }
      return () => {
        active = false;
      };
      // dataVersion: ricarica dopo ogni modifica ai dati; attempt: «Riprova»
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [db, vehicleId, dataVersion, attempt]),
  );

  return { entries, failed, retry: () => setAttempt((n) => n + 1) };
}
