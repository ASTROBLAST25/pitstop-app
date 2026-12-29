/**
 * Le cinque schede in basso (SPEC.md §6.1): Home, Interventi, Scadenze, Rifornimenti, Costi.
 * Nell'intestazione: selettore del veicolo e pulsante Impostazioni.
 * Dopo un aggiornamento, da qui si apre una volta la pagina delle novità (S21). Nell'app vera, da qui
 * parte anche il controllo giornaliero di una versione nuova su GitHub (P59).
 */
import { Tabs } from 'expo-router/js-tabs';
import { useWindowDimensions, type ColorValue } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SettingsButton, VehicleSelectorButton } from '@/components/header-buttons';
import { Icon, type IconName } from '@/components/ui';
import { useUpdateCheckAtStartup } from '@/state/update-check';
import { useWhatsNewAtStartup } from '@/state/whats-new';
import { usePalette } from '@/theme/use-palette';

/** La barra in basso ha un'altezza fissa e cinque nomi: oltre questo ingrandimento si taglierebbero. */
const MAX_TAB_SCALE = 1.1;
/** Con i gesti a tutto schermo alcuni telefoni non lasciano margine sotto: le scritte finirebbero sul bordo. */
const MIN_TAB_BOTTOM = 8;

export default function TabsLayout() {
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  // Quanto rimpicciolire prima che il telefono ingrandisca: 1 con le scritte normali.
  const shrink = Math.min(1, MAX_TAB_SCALE / useWindowDimensions().fontScale);
  const tabIcon = (name: IconName) =>
    function TabIcon({ color }: { color: ColorValue }) {
      return <Icon name={name} size={22 * shrink} color={color} />;
    };
  useWhatsNewAtStartup();
  useUpdateCheckAtStartup();
  return (
    <Tabs
      safeAreaInsets={{ bottom: Math.max(insets.bottom, MIN_TAB_BOTTOM) }}
      screenOptions={{
        headerTitle: () => <VehicleSelectorButton />,
        headerTitleAlign: 'left',
        headerRight: () => <SettingsButton />,
        headerStyle: { backgroundColor: palette.surface },
        tabBarStyle: { backgroundColor: palette.surface, borderTopColor: palette.border },
        tabBarActiveTintColor: palette.primary,
        tabBarInactiveTintColor: palette.muted,
        tabBarLabelStyle: { fontSize: 10 * shrink },
        sceneStyle: { backgroundColor: palette.background },
      }}>
      <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: tabIcon('home') }} />
      <Tabs.Screen
        name="interventi"
        options={{ title: 'Interventi', tabBarIcon: tabIcon('build') }}
      />
      <Tabs.Screen name="scadenze" options={{ title: 'Scadenze', tabBarIcon: tabIcon('event') }} />
      <Tabs.Screen
        name="rifornimenti"
        options={{ title: 'Rifornimenti', tabBarIcon: tabIcon('local_gas_station') }}
      />
      <Tabs.Screen name="costi" options={{ title: 'Costi', tabBarIcon: tabIcon('bar_chart') }} />
    </Tabs>
  );
}
