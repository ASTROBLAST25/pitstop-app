/**
 * Pulsanti dell'intestazione delle schede: selettore del veicolo (nome · targa) e Impostazioni.
 */
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { useAppState } from '@/state/app-state';
import { SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

import { AppText, Icon } from './ui';
import { VehicleAvatar } from './vehicle-photo';

export function VehicleSelectorButton() {
  const { selectedVehicle } = useAppState();
  const palette = usePalette();
  const label = selectedVehicle ? selectedVehicle.name : 'Nessun veicolo';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Veicolo selezionato: ${label}. Tocca per cambiare.`}
      onPress={() => router.push('/selettore-veicolo')}
      style={styles.selector}>
      {selectedVehicle ? <VehicleAvatar photoFile={selectedVehicle.photoFile} size={32} /> : null}
      <View style={styles.selectorText}>
        <AppText variant="subtitle" numberOfLines={1}>
          {label}
        </AppText>
        {selectedVehicle?.plate ? (
          <AppText variant="caption" numberOfLines={1}>
            {selectedVehicle.plate}
          </AppText>
        ) : null}
      </View>
      <Icon name="expand_more" color={palette.textSecondary} />
    </Pressable>
  );
}

export function SettingsButton() {
  const palette = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Impostazioni"
      onPress={() => router.push('/impostazioni')}
      hitSlop={12}
      style={styles.settings}>
      <Icon name="settings" color={palette.text} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  selector: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, maxWidth: 260 },
  selectorText: { flexShrink: 1, marginLeft: SPACING.xs },
  settings: { paddingHorizontal: SPACING.lg },
});
