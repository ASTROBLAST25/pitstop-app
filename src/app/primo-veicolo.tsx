/**
 * Primo avvio, passo 2: il primo veicolo (SPEC.md §6.2, S0).
 * Al salvataggio il primo avvio è completato. Con un modello si passa alla procedura guidata
 * (ultime esecuzioni e scadenze); senza modello, direttamente alle schede.
 * Il primo avvio viene segnato come completato SUBITO dopo il salvataggio: se l'app venisse
 * chiusa a metà della procedura guidata, alla riapertura si arriva alla Home, che ricorda
 * di completare i dati.
 */
import { router } from 'expo-router';

import { AppText, Screen } from '@/components/ui';
import { VehicleForm } from '@/components/vehicle-form';
import { useAppState } from '@/state/app-state';
import { allowExit } from '@/components/unsaved';

export default function FirstVehicleScreen() {
  const { selectVehicle, setOnboardingDone } = useAppState();
  return (
    <Screen>
      <AppText variant="caption">I campi con * sono obbligatori. Potrai modificare tutto anche dopo.</AppText>
      <VehicleForm
        mode="create"
        onSaved={async (id, { needsSetup }) => {
          await selectVehicle(id);
          allowExit();
          if (needsSetup) router.replace({ pathname: '/configura/[vehicleId]', params: { vehicleId: id, prima: '1' } });
          await setOnboardingDone(true);
        }}
      />
    </Screen>
  );
}
