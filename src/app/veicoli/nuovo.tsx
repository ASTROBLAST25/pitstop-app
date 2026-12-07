/** Nuovo veicolo: dopo il salvataggio diventa il veicolo selezionato. */
import { router } from 'expo-router';

import { AppText, Screen } from '@/components/ui';
import { VehicleForm } from '@/components/vehicle-form';
import { useAppState } from '@/state/app-state';

export default function NewVehicleScreen() {
  const { selectVehicle } = useAppState();
  return (
    <Screen>
      <AppText variant="caption">I campi con * sono obbligatori.</AppText>
      <VehicleForm
        mode="create"
        onSaved={async (id) => {
          await selectVehicle(id);
          router.dismissTo('/');
        }}
      />
    </Screen>
  );
}
