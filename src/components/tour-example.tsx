/**
 * Le schede del tutorial con l'auto di esempio (v1.6, SPEC.md P85).
 *
 * I dati finti stanno in un database in memoria: niente file, e l'app fuori dal tutorial (notifiche,
 * widget, backup, le schede vere) continua a usare solo quello dell'utente. Qui sotto cambiano solo
 * useDb() e useAppState(); non si usa AppStateProvider perché aggiornerebbe anche il widget.
 */
import { useEffect, useState, type ReactNode } from 'react';

import { openMemoryDatabase, prepareDatabase, type Db } from '@/db/database';
import { fillWithExampleData } from '@/db/example-data';
import { DbContext } from '@/db/provider';
import { listVehicles, type VehicleWithKm } from '@/db/vehicles';
import { today } from '@/domain/clock';
import { AppStateContext, useAppState } from '@/state/app-state';

export interface Example {
  db: Db;
  vehicle: VehicleWithKm;
}

/** Le letture ancora in corso quando si esce finiscono prima che il database si chiuda. */
const CLOSE_AFTER_MS = 5000;

/** Prepara l'auto di esempio; 'errore' se non riesce. Uscendo, il database sparisce. */
export function useExample(): Example | 'errore' | null {
  const [example, setExample] = useState<Example | 'errore' | null>(null);
  useEffect(() => {
    let active = true;
    let close: (() => Promise<void>) | null = null;
    const closeLater = () => {
      const run = close;
      close = null;
      if (run) setTimeout(() => run().catch(() => undefined), CLOSE_AFTER_MS);
    };
    (async () => {
      const memory = await openMemoryDatabase();
      close = memory.close;
      await prepareDatabase(memory.db);
      await fillWithExampleData(memory.db, today());
      const [vehicle] = await listVehicles(memory.db);
      if (active) setExample({ db: memory.db, vehicle });
      else closeLater();
    })().catch(() => {
      if (active) setExample('errore');
      closeLater();
    });
    return () => {
      active = false;
      closeLater();
    };
  }, []);
  return example;
}

const nothing = async () => undefined;

export function ExampleProvider({ example, children }: { example: Example; children: ReactNode }) {
  const { categories } = useAppState();
  return (
    <DbContext.Provider value={example.db}>
      <AppStateContext.Provider
        value={{
          ready: true,
          loadError: null,
          onboardingDone: true,
          vehicles: [example.vehicle],
          activeVehicles: [example.vehicle],
          selectedVehicleId: example.vehicle.id,
          selectedVehicle: example.vehicle,
          categories,
          dataVersion: 1,
          refresh: nothing,
          selectVehicle: nothing,
          setOnboardingDone: nothing,
        }}>
        {children}
      </AppStateContext.Provider>
    </DbContext.Provider>
  );
}
