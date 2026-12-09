/** Nuovo piano di manutenzione per il veicolo selezionato (SPEC.md §6.2, S6). */
import { router } from 'expo-router';

import { PlanForm } from '@/components/plan-form';
import { AppText, Screen } from '@/components/ui';
import { useAppState } from '@/state/app-state';
import { allowExit } from '@/components/unsaved';

export default function NewPlanScreen() {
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
      <PlanForm
        mode="create"
        vehicleId={selectedVehicle.id}
        onSaved={async () => {
          await refresh();
          allowExit();
          router.back();
        }}
      />
    </Screen>
  );
}
