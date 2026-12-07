/**
 * Stato condiviso dell'app: elenco veicoli, veicolo selezionato, primo avvio completato.
 *
 * Dopo ogni modifica ai dati le schermate chiamano refresh(): l'elenco viene riletto dal
 * database e `dataVersion` aumenta, così chi mostra dati calcolati sa che deve ricaricarli.
 */
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';

import { useDb } from '@/db/provider';
import { getSetting, setSetting, SETTING_KEYS } from '@/db/settings';
import { listVehicles, type VehicleWithKm } from '@/db/vehicles';
import { nowTimestamp } from '@/domain/clock';

interface LoadedState {
  ready: boolean;
  loadError: string | null;
  onboardingDone: boolean;
  vehicles: VehicleWithKm[];
  selectedVehicleId: string | null;
  dataVersion: number;
}

export interface AppState extends LoadedState {
  activeVehicles: VehicleWithKm[];
  selectedVehicle: VehicleWithKm | null;
  refresh(): Promise<void>;
  selectVehicle(id: string): Promise<void>;
  setOnboardingDone(done: boolean): Promise<void>;
}

const AppStateContext = createContext<AppState | null>(null);

const INITIAL: LoadedState = {
  ready: false,
  loadError: null,
  onboardingDone: false,
  vehicles: [],
  selectedVehicleId: null,
  dataVersion: 0,
};

export function AppStateProvider({ children }: { children: ReactNode }) {
  const db = useDb();
  const [state, setState] = useState<LoadedState>(INITIAL);

  const refresh = useCallback(async () => {
    try {
      const [vehicles, onboardingDone, savedId] = await Promise.all([
        listVehicles(db),
        getSetting<boolean>(db, SETTING_KEYS.onboardingDone),
        getSetting<string>(db, SETTING_KEYS.selectedVehicleId),
      ]);
      // Se il veicolo selezionato non c'è più (eliminato o archiviato), si passa al primo attivo.
      const active = vehicles.filter((v) => !v.archived);
      const selected = active.find((v) => v.id === savedId) ?? active[0] ?? null;
      if (selected && selected.id !== savedId) {
        await setSetting(db, SETTING_KEYS.selectedVehicleId, selected.id);
      }
      // Da qui si contano i 30 giorni del promemoria di backup se non c'è mai stato un backup
      // (SPEC.md §7.5). Per chi aveva già finito il primo avvio prima della fase 5, conta da oggi.
      if (onboardingDone === true && (await getSetting<string>(db, SETTING_KEYS.firstLaunchDoneAt)) === null) {
        await setSetting(db, SETTING_KEYS.firstLaunchDoneAt, nowTimestamp());
      }
      setState((prev) => ({
        ready: true,
        loadError: null,
        onboardingDone: onboardingDone === true,
        vehicles,
        selectedVehicleId: selected?.id ?? null,
        dataVersion: prev.dataVersion + 1,
      }));
    } catch (error) {
      setState((prev) => ({ ...prev, ready: true, loadError: error instanceof Error ? error.message : String(error) }));
    }
  }, [db]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const selectVehicle = useCallback(
    async (id: string) => {
      await setSetting(db, SETTING_KEYS.selectedVehicleId, id);
      await refresh();
    },
    [db, refresh],
  );

  const setOnboardingDone = useCallback(
    async (done: boolean) => {
      await setSetting(db, SETTING_KEYS.onboardingDone, done);
      await refresh();
    },
    [db, refresh],
  );

  const activeVehicles = state.vehicles.filter((v) => !v.archived);
  const selectedVehicle = activeVehicles.find((v) => v.id === state.selectedVehicleId) ?? null;

  return (
    <AppStateContext.Provider
      value={{ ...state, activeVehicles, selectedVehicle, refresh, selectVehicle, setOnboardingDone }}>
      {children}
    </AppStateContext.Provider>
  );
}

export function useAppState(): AppState {
  const value = useContext(AppStateContext);
  if (!value) throw new Error('useAppState() va usato dentro <AppStateProvider>');
  return value;
}
