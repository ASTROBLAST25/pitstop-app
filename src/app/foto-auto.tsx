/**
 * Foto dell'auto (v1.4, SPEC.md P62): si apre toccando il cerchio dell'auto nella Home.
 * Stesso riquadro di "Modifica veicolo".
 */
import { useLocalSearchParams } from 'expo-router';

import { AppText, Screen } from '@/components/ui';
import { VehiclePhotoCard } from '@/components/vehicle-photo';
import { useAppState } from '@/state/app-state';

export default function VehiclePhotoScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { vehicles } = useAppState();
  const vehicle = vehicles.find((v) => v.id === id);
  if (!vehicle) {
    return (
      <Screen>
        <AppText>Quest&apos;auto non esiste più.</AppText>
      </Screen>
    );
  }
  return (
    <Screen>
      <AppText variant="title">{vehicle.name}</AppText>
      <VehiclePhotoCard vehicleId={vehicle.id} photoFile={vehicle.photoFile} />
    </Screen>
  );
}
