/** Nuovo rifornimento per il veicolo selezionato (SPEC.md §6.2, S10). */
import { router } from 'expo-router';

import { toast } from '@/components/confirm';
import { FuelForm } from '@/components/fuel-form';
import { AppText, Screen } from '@/components/ui';
import { fuelLogEnabled } from '@/domain/fuel';
import { useAppState } from '@/state/app-state';
import { askFuelListTop } from '@/state/fuel-list-top';
import { allowExit } from '@/components/unsaved';

export default function NewFuelScreen() {
  const { selectedVehicle, refresh } = useAppState();

  if (!selectedVehicle) {
    return (
      <Screen>
        <AppText>Nessuna auto attiva: aggiungine una dalla Home.</AppText>
      </Screen>
    );
  }
  if (!fuelLogEnabled(selectedVehicle.fuelType)) {
    return (
      <Screen>
        <AppText>{`Il registro dei rifornimenti è disponibile per le auto a benzina, diesel o GPL: «${selectedVehicle.name}» usa un altro carburante.`}</AppText>
      </Screen>
    );
  }

  return (
    <Screen>
      <AppText variant="caption">{`Auto: ${selectedVehicle.name}. I campi con * sono obbligatori.`}</AppText>
      <FuelForm
        mode="create"
        vehicleId={selectedVehicle.id}
        vehicleFuel={selectedVehicle.fuelType}
        onSaved={async () => {
          await refresh();
          allowExit();
          askFuelListTop();
          router.back();
          toast('Rifornimento salvato');
        }}
      />
    </Screen>
  );
}
