/**
 * Stato condiviso dell'app: elenco veicoli, veicolo selezionato, primo avvio completato,
 * categorie di interventi e piani (comprese quelle dell'utente, v1.1).
 *
 * Dopo ogni modifica ai dati le schermate chiamano refresh(): l'elenco viene riletto dal
 * database e `dataVersion` aumenta, così chi mostra dati calcolati sa che deve ricaricarli.
 */
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';

import { loadCategoryData } from '@/db/categories';
import { fillMissingServiceSlots } from '@/db/plans';
import { useDb } from '@/db/provider';
import { getSetting, setSetting, SETTING_KEYS } from '@/db/settings';
import { listVehicles, type VehicleWithKm } from '@/db/vehicles';
import { isCustomCategoryIcon } from '@/domain/categories';
import { nowTimestamp } from '@/domain/clock';
import { allCategories, categoryInfo, setCategoryData, type CategoryInfo } from '@/domain/service';
import { updateScadenzeWidget } from '@/widget/task-handler';

import { markSetupThisSession } from './session';

interface LoadedState {
  ready: boolean;
  loadError: string | null;
  onboardingDone: boolean;
  vehicles: VehicleWithKm[];
  selectedVehicleId: string | null;
  /** Tutte le categorie per i moduli: già pronte, dell'utente, "Altro" per ultima. */
  categories: readonly CategoryInfo[];
  dataVersion: number;
}

export interface AppState extends LoadedState {
  activeVehicles: VehicleWithKm[];
  selectedVehicle: VehicleWithKm | null;
  refresh(): Promise<void>;
  selectVehicle(id: string): Promise<void>;
  setOnboardingDone(done: boolean): Promise<void>;
}

/** Esportato solo per il tutorial, che mostra le schede con l'auto di esempio (components/tour-example.tsx). */
export const AppStateContext = createContext<AppState | null>(null);

const INITIAL: LoadedState = {
  ready: false,
  loadError: null,
  onboardingDone: false,
  vehicles: [],
  selectedVehicleId: null,
  categories: allCategories(),
  dataVersion: 0,
};

export function AppStateProvider({ children }: { children: ReactNode }) {
  const db = useDb();
  const [state, setState] = useState<LoadedState>(INITIAL);

  const refresh = useCallback(async () => {
    try {
      // "Al tagliando" dei piani di prima della v1.1 o di un backup vecchio (migrazione 8).
      await fillMissingServiceSlots(db);
      const [vehicles, onboardingDone, savedId, categoryData] = await Promise.all([
        listVehicles(db),
        getSetting<boolean>(db, SETTING_KEYS.onboardingDone),
        getSetting<string>(db, SETTING_KEYS.selectedVehicleId),
        loadCategoryData(db),
      ]);
      // Prima di tutto il resto: nomi, icone e colori delle categorie servono a tutte le schermate.
      setCategoryData(categoryData, isCustomCategoryIcon);
      // Benvenuto o ripristino dal benvenuto in questa apertura: le novità non servono (S21).
      if (onboardingDone !== true) markSetupThisSession();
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
        categories: allCategories(),
        dataVersion: prev.dataVersion + 1,
      }));
      // Il widget mostra gli stessi dati: si ridisegna dopo ogni modifica e cambio di veicolo.
      void updateScadenzeWidget(db);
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

/**
 * Nome e icona di una categoria (anche delle tue), letti dallo stato dell'app. Le schermate
 * devono usare questo e non `categoryLabel`/`categoryIcon`: il React Compiler ricorda ciò che
 * una schermata ha calcolato finché i suoi ingressi non cambiano, e l'elenco in memoria di
 * `domain/service` non è un ingresso. Così le schermate rimaste aperte (Costi, Interventi…)
 * mostrano subito il nome o l'icona nuovi. Una chiave sconosciuta vale "Altro".
 */
export function useCategoryInfo(): (key: string) => CategoryInfo {
  const { categories } = useAppState();
  const byKey = new Map<string, CategoryInfo>(categories.map((c) => [c.key, c]));
  return (key) => byKey.get(key) ?? categoryInfo(key);
}
