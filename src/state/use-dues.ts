/**
 * Carica il riepilogo delle scadenze di un veicolo quando la schermata è visibile,
 * e lo ricarica dopo ogni modifica ai dati (dataVersion) o cambio della data simulata.
 * "Oggi" si legge qui, nel caricamento, e non durante il disegno della schermata.
 */
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { loadVehicleDues, type VehicleDues } from '@/db/dues';
import { useDb } from '@/db/provider';
import { today } from '@/domain/clock';

import { useAppState } from './app-state';

export function useVehicleDues(vehicleId: string | null): { dues: VehicleDues | null; error: string | null } {
  const db = useDb();
  const { dataVersion } = useAppState();
  const [dues, setDues] = useState<VehicleDues | null>(null);
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      if (vehicleId) {
        loadVehicleDues(db, vehicleId, today()).then(
          (value) => {
            if (!active) return;
            setDues(value);
            setError(null);
          },
          (e: unknown) => {
            if (active) setError(e instanceof Error ? e.message : String(e));
          },
        );
      } else {
        setDues(null);
      }
      return () => {
        active = false;
      };
      // dataVersion: ricarica dopo ogni modifica ai dati (e dopo il cambio della data simulata)
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [db, vehicleId, dataVersion]),
  );

  // Mentre si carica un altro veicolo, non mostrare i dati di quello precedente.
  return { dues: dues?.vehicleId === vehicleId ? dues : null, error };
}
