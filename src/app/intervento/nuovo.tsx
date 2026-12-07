/** Nuovo intervento per il veicolo selezionato (SPEC.md §6.2, S3). */
import { router } from 'expo-router';

import { ServiceForm } from '@/components/service-form';
import { AppText, Screen } from '@/components/ui';
import { useAppState } from '@/state/app-state';

export default function NewServiceScreen() {
  const { selectedVehicle, refresh } = useAppState();

  if (!selectedVehicle) {
    return (
      <Screen>
        <AppText>Nessun veicolo attivo: aggiungine uno dalla Home.</AppText>
      </Screen>
    );
  }

  return (
    <Screen>
      <AppText variant="caption">{`Veicolo: ${selectedVehicle.name}. I campi con * sono obbligatori.`}</AppText>
      <ServiceForm
        mode="create"
        vehicleId={selectedVehicle.id}
        defaultKm={selectedVehicle.currentKm}
        onSaved={async () => {
          await refresh();
          router.back();
        }}
      />
    </Screen>
  );
}
