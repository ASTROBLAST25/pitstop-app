/**
 * Gestione veicoli: attivi e archiviati. Toccando un veicolo si apre la modifica
 * (con Archivia / Ripristina / Elimina).
 */
import { router } from 'expo-router';
import { View } from 'react-native';

import { AppText, Button, ListRow, Screen, SectionTitle } from '@/components/ui';
import { VehicleAvatar } from '@/components/vehicle-photo';
import type { VehicleWithKm } from '@/db/vehicles';
import { formatKm } from '@/domain/format';
import { vehicleDescription } from '@/domain/vehicle';
import { useAppState } from '@/state/app-state';

function VehicleRow({ vehicle }: { vehicle: VehicleWithKm }) {
  return (
    <ListRow
      leading={<VehicleAvatar photoFile={vehicle.photoFile} size={36} icon={vehicle.archived ? 'inventory_2' : 'directions_car'} />}
      title={vehicle.name}
      titleLines={2}
      subtitle={[vehicleDescription(vehicle), vehicle.plate].filter(Boolean).join(' · ')}
      right={vehicle.currentKm !== null ? formatKm(vehicle.currentKm) : undefined}
      onPress={() => router.push({ pathname: '/veicoli/[id]', params: { id: vehicle.id } })}
    />
  );
}

export default function VehiclesScreen() {
  const { vehicles } = useAppState();
  const active = vehicles.filter((v) => !v.archived);
  const archived = vehicles.filter((v) => v.archived);

  return (
    <Screen>
      <Button label="Aggiungi auto" icon="add" onPress={() => router.push('/veicoli/nuovo')} />

      <View>
        <SectionTitle>Attive</SectionTitle>
        {active.length === 0 ? <AppText variant="caption">Nessuna auto attiva.</AppText> : null}
        {active.map((v) => (
          <VehicleRow key={v.id} vehicle={v} />
        ))}
      </View>

      {archived.length > 0 ? (
        <View>
          <SectionTitle>Archiviate</SectionTitle>
          <AppText variant="caption">
            Storico conservato; non compaiono nel selettore e non danno avvisi. Per rivederlo, tocca l&apos;auto e scegli
            «Ripristina auto».
          </AppText>
          {archived.map((v) => (
            <VehicleRow key={v.id} vehicle={v} />
          ))}
        </View>
      ) : null}
    </Screen>
  );
}
