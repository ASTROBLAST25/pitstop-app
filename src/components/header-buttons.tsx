/**
 * Pulsanti dell'intestazione: selettore del veicolo (nome · targa) e Impostazioni nelle schede,
 * matita «Modifica» nelle pagine di dettaglio (22/12/2026).
 */
import { router, Stack, type Href } from 'expo-router';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { useAppState } from '@/state/app-state';
import { SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

import { AppText, Icon } from './ui';
import { VehicleAvatar } from './vehicle-photo';

export function VehicleSelectorButton() {
  const { selectedVehicle } = useAppState();
  const palette = usePalette();
  const { width, fontScale } = useWindowDimensions();
  const label = selectedVehicle ? selectedVehicle.name : 'Nessuna auto';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Auto selezionata: ${label}. Tocca per cambiare.`}
      onPress={() => router.push('/selettore-veicolo')}
      // Tutta la larghezza tranne i margini e l'icona delle Impostazioni.
      style={[styles.selector, { maxWidth: width - 22 * fontScale - 4 * SPACING.lg }]}>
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

/** La matita in alto a destra di una pagina di dettaglio: apre il modulo per modificare. */
export function EditInHeader({ href }: { href: Href }) {
  return <Stack.Screen options={{ headerRight: () => <EditButton href={href} /> }} />;
}

function EditButton({ href }: { href: Href }) {
  const palette = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Modifica"
      onPress={() => router.push(href)}
      hitSlop={8}
      style={styles.edit}>
      <Icon name="edit" color={palette.primary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  edit: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  selector: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs },
  selectorText: { flexShrink: 1, marginLeft: SPACING.xs },
  settings: { paddingHorizontal: SPACING.lg },
});
