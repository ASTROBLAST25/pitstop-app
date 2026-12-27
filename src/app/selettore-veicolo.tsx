/**
 * Selettore del veicolo (SPEC.md §6.2): elenco dei veicoli attivi, il selezionato con la spunta.
 * Gli archiviati non compaiono qui: si gestiscono da Impostazioni → Veicoli.
 */
import { router } from 'expo-router';
import { View } from 'react-native';

import { AppText, Button, ListRow, Screen } from '@/components/ui';
import { VehicleAvatar } from '@/components/vehicle-photo';
import { formatKm } from '@/domain/format';
import { vehicleDescription } from '@/domain/vehicle';
import { useAppState } from '@/state/app-state';
import { SPACING } from '@/theme/colors';

export default function VehicleSelectorScreen() {
  const { activeVehicles, selectedVehicleId, selectVehicle } = useAppState();

  return (
    <Screen>
      {activeVehicles.length === 0 ? <AppText>Nessuna auto attiva.</AppText> : null}
      <View>
        {activeVehicles.map((v) => (
          <ListRow
            key={v.id}
            leading={<VehicleAvatar photoFile={v.photoFile} size={36} />}
            title={v.name}
            titleLines={2}
            subtitle={[vehicleDescription(v), v.plate].filter(Boolean).join(' · ')}
            right={v.currentKm !== null ? formatKm(v.currentKm) : undefined}
            selected={v.id === selectedVehicleId}
            onPress={async () => {
              await selectVehicle(v.id);
              router.back();
            }}
          />
        ))}
      </View>
      <View style={{ gap: SPACING.sm }}>
        <Button label="Aggiungi auto" icon="add" onPress={() => router.push('/veicoli/nuovo')} />
        <Button label="Gestisci auto" variant="secondary" onPress={() => router.push('/veicoli')} />
      </View>
    </Screen>
  );
}
