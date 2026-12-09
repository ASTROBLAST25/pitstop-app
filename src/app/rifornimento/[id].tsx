/**
 * Rifornimento (SPEC.md §6.2, S10): si apre toccando una voce dell'elenco, direttamente nel modulo
 * di modifica, con "Elimina" in fondo.
 */
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';

import { FuelForm } from '@/components/fuel-form';
import { AppText, Screen } from '@/components/ui';
import { getFuelEntry } from '@/db/fuel';
import { useDb } from '@/db/provider';
import { getVehicle } from '@/db/vehicles';
import type { FuelEntry } from '@/domain/fuel';
import type { FuelType } from '@/domain/vehicle';
import { useAppState } from '@/state/app-state';
import { allowExit } from '@/components/unsaved';

export default function FuelEntryScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const db = useDb();
  const { refresh } = useAppState();
  const [loaded, setLoaded] = useState<{ entry: FuelEntry; vehicleFuel: FuelType; vehicleName: string } | null>(null);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      const entry = await getFuelEntry(db, id);
      const vehicle = entry ? await getVehicle(db, entry.vehicleId) : null;
      if (!active) return;
      if (!entry || !vehicle) {
        setMissing(true);
        return;
      }
      setLoaded({ entry, vehicleFuel: vehicle.fuelType, vehicleName: vehicle.name });
    })();
    return () => {
      active = false;
    };
  }, [db, id]);

  if (missing) {
    return (
      <Screen>
        <AppText>Questo rifornimento non esiste più.</AppText>
      </Screen>
    );
  }
  if (!loaded) return <Screen>{null}</Screen>;

  const done = async () => {
    await refresh();
    allowExit();
    router.back();
  };

  return (
    <Screen>
      <AppText variant="caption">{`Veicolo: ${loaded.vehicleName}. I campi con * sono obbligatori.`}</AppText>
      <FuelForm mode="edit" entry={loaded.entry} vehicleFuel={loaded.vehicleFuel} onSaved={done} onDeleted={done} />
    </Screen>
  );
}
