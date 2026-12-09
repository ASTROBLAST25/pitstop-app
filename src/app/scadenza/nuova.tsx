/** Nuova scadenza amministrativa per il veicolo selezionato (SPEC.md §6.2, S7). */
import { router } from 'expo-router';
import { useEffect, useState } from 'react';

import { DeadlineForm } from '@/components/deadline-form';
import { AppText, Screen } from '@/components/ui';
import { listOpenTypes } from '@/db/deadlines';
import { useDb } from '@/db/provider';
import type { AdminType } from '@/domain/schedule';
import { useAppState } from '@/state/app-state';
import { allowExit } from '@/components/unsaved';

export default function NewDeadlineScreen() {
  const db = useDb();
  const { selectedVehicle, refresh } = useAppState();
  const [openTypes, setOpenTypes] = useState<AdminType[] | null>(null);

  const vehicleId = selectedVehicle?.id ?? null;
  useEffect(() => {
    if (!vehicleId) return;
    listOpenTypes(db, vehicleId).then(setOpenTypes, () => setOpenTypes([]));
  }, [db, vehicleId]);

  if (!selectedVehicle) {
    return (
      <Screen>
        <AppText>Nessun veicolo attivo: aggiungine uno dalla Home.</AppText>
      </Screen>
    );
  }
  if (openTypes === null) return <Screen>{null}</Screen>;

  return (
    <Screen>
      <AppText variant="caption">{`Veicolo: ${selectedVehicle.name}. I campi con * sono obbligatori.`}</AppText>
      <DeadlineForm
        mode="create"
        vehicleId={selectedVehicle.id}
        openTypes={openTypes}
        fuelType={selectedVehicle.fuelType}
        registrationDate={selectedVehicle.registrationDate}
        onSaved={async () => {
          await refresh();
          allowExit();
          router.back();
        }}
      />
    </Screen>
  );
}
