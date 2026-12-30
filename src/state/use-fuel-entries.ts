/**
 * I rifornimenti di un veicolo per le schermate che li mostrano (Rifornimenti, «Consumi», «Prezzo al
 * litro»): vedi useLoad.
 */
import { useCallback } from 'react';

import { listFuelEntries } from '@/db/fuel';
import { useDb } from '@/db/provider';
import type { FuelEntry } from '@/domain/fuel';

import { useLoad } from './use-load';

export function useFuelEntries(vehicleId: string | null): { entries: FuelEntry[] | null; failed: boolean; retry: () => void } {
  const db = useDb();
  const load = useCallback(
    (): Promise<FuelEntry[]> => (vehicleId ? listFuelEntries(db, vehicleId) : Promise.resolve([])),
    [db, vehicleId],
  );
  const { data, failed, retry } = useLoad(load);
  return { entries: data, failed, retry };
}
