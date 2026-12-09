/**
 * Nuovo veicolo: dopo il salvataggio diventa il veicolo selezionato.
 * Con un modello si passa alla procedura guidata (ultime esecuzioni e scadenze).
 */
import { router } from 'expo-router';

import { AppText, Screen } from '@/components/ui';
import { VehicleForm } from '@/components/vehicle-form';
import { useAppState } from '@/state/app-state';
import { allowExit } from '@/components/unsaved';

export default function NewVehicleScreen() {
  const { selectVehicle } = useAppState();
  return (
    <Screen>
      <AppText variant="caption">I campi con * sono obbligatori.</AppText>
      <VehicleForm
        mode="create"
        onSaved={async (id, { needsSetup }) => {
          await selectVehicle(id);
          allowExit();
          if (needsSetup) router.replace({ pathname: '/configura/[vehicleId]', params: { vehicleId: id, prima: '1' } });
          else router.dismissTo('/');
        }}
      />
    </Screen>
  );
}
