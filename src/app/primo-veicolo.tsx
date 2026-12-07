/**
 * Primo avvio, passo 2: il primo veicolo. Al salvataggio il primo avvio è completato
 * e l'app passa alle schede.
 */
import { AppText, Screen } from '@/components/ui';
import { VehicleForm } from '@/components/vehicle-form';
import { useAppState } from '@/state/app-state';

export default function FirstVehicleScreen() {
  const { selectVehicle, setOnboardingDone } = useAppState();
  return (
    <Screen>
      <AppText variant="caption">I campi con * sono obbligatori. Potrai modificare tutto anche dopo.</AppText>
      <VehicleForm
        mode="create"
        onSaved={async (id) => {
          await selectVehicle(id);
          await setOnboardingDone(true);
        }}
      />
    </Screen>
  );
}
