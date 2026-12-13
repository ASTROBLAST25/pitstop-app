/**
 * Le cinque schede in basso (SPEC.md §6.1): Home, Interventi, Scadenze, Rifornimenti, Costi.
 * Nell'intestazione: selettore del veicolo e pulsante Impostazioni.
 * Dopo un aggiornamento, da qui si apre una volta la pagina delle novità (S21). Nell'app vera, da qui
 * parte anche il controllo giornaliero di una versione nuova su GitHub (P59).
 */
import { Tabs } from 'expo-router/js-tabs';

import { SettingsButton, VehicleSelectorButton } from '@/components/header-buttons';
import { Icon } from '@/components/ui';
import { useUpdateCheckAtStartup } from '@/state/update-check';
import { useWhatsNewAtStartup } from '@/state/whats-new';
import { usePalette } from '@/theme/use-palette';

export default function TabsLayout() {
  const palette = usePalette();
  useWhatsNewAtStartup();
  useUpdateCheckAtStartup();
  return (
    <Tabs
      screenOptions={{
        headerTitle: () => <VehicleSelectorButton />,
        headerTitleAlign: 'left',
        headerRight: () => <SettingsButton />,
        headerStyle: { backgroundColor: palette.surface },
        tabBarStyle: { backgroundColor: palette.surface, borderTopColor: palette.border },
        tabBarActiveTintColor: palette.primary,
        tabBarInactiveTintColor: palette.muted,
        sceneStyle: { backgroundColor: palette.background },
      }}>
      <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: ({ color }) => <Icon name="home" color={color} /> }} />
      <Tabs.Screen
        name="interventi"
        options={{ title: 'Interventi', tabBarIcon: ({ color }) => <Icon name="build" color={color} /> }}
      />
      <Tabs.Screen name="scadenze" options={{ title: 'Scadenze', tabBarIcon: ({ color }) => <Icon name="event" color={color} /> }} />
      <Tabs.Screen
        name="rifornimenti"
        options={{ title: 'Rifornimenti', tabBarIcon: ({ color }) => <Icon name="local_gas_station" color={color} /> }}
      />
      <Tabs.Screen name="costi" options={{ title: 'Costi', tabBarIcon: ({ color }) => <Icon name="bar_chart" color={color} /> }} />
    </Tabs>
  );
}
