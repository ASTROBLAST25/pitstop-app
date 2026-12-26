/**
 * Carica i dati della «Spesa prevista» (P91) per una o più auto quando la schermata è visibile, e li
 * ricarica dopo ogni modifica. "Oggi" si legge nel caricamento, come in use-dues.ts.
 */
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { loadForecastData, type VehicleForecastData } from '@/db/forecast';
import { useDb } from '@/db/provider';
import { today, type IsoDate } from '@/domain/clock';

import { useAppState } from './app-state';

interface Loaded {
  key: string;
  today: IsoDate;
  vehicles: VehicleForecastData[];
}

export function useForecast(vehicleIds: readonly string[]): { data: Loaded | null; error: string | null } {
  const db = useDb();
  const { dataVersion } = useAppState();
  const [data, setData] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const key = vehicleIds.join(',');

  useFocusEffect(
    useCallback(() => {
      let active = true;
      const day = today();
      const ids = key === '' ? [] : key.split(',');
      Promise.all(ids.map((id) => loadForecastData(db, id, day))).then(
        (vehicles) => {
          if (!active) return;
          setData({ key, today: day, vehicles });
          setError(null);
        },
        (e: unknown) => {
          if (active) setError(e instanceof Error ? e.message : String(e));
        },
      );
      return () => {
        active = false;
      };
      // dataVersion: ricarica dopo ogni modifica ai dati (e dopo il cambio della data simulata)
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [db, key, dataVersion]),
  );

  // Mentre si caricano altre auto, non mostrare i dati di quelle precedenti.
  return { data: data?.key === key ? data : null, error };
}
