/**
 * Impostazioni (SPEC.md §6.2, S12).
 * Le voci delle fasi successive sono visibili ma disattivate, con la fase in cui arrivano.
 */
import { router } from 'expo-router';
import { View } from 'react-native';

import { AppText, ListRow, Screen, SectionTitle } from '@/components/ui';
import { useAppState } from '@/state/app-state';

export default function SettingsScreen() {
  const { vehicles } = useAppState();
  return (
    <Screen>
      <View>
        <SectionTitle>Dati</SectionTitle>
        <ListRow
          icon="directions_car"
          title="Veicoli"
          subtitle={`${vehicles.length} ${vehicles.length === 1 ? 'veicolo' : 'veicoli'} · aggiungi, modifica, archivia`}
          onPress={() => router.push('/veicoli')}
        />
        <ListRow
          icon="backup"
          title="Backup e ripristino"
          subtitle="File ZIP con dati e foto, Google Drive"
          onPress={() => router.push('/impostazioni/backup')}
        />
      </View>

      <View>
        <SectionTitle>Preferenze</SectionTitle>
        <ListRow
          icon="notifications"
          title="Notifiche"
          subtitle="Avvisi delle scadenze verso le 9:00"
          onPress={() => router.push('/impostazioni/notifiche')}
        />
        <ListRow icon="lock" title="Blocco con impronta o PIN" subtitle="Disponibile dalla fase 8" disabled />
        <ListRow icon="dark_mode" title="Tema" subtitle="Automatico: segue il tema chiaro o scuro del telefono" />
      </View>

      <View>
        <SectionTitle>App</SectionTitle>
        <ListRow icon="info" title="Informazioni" onPress={() => router.push('/impostazioni/informazioni')} />
        {__DEV__ ? (
          <ListRow
            icon="construction"
            title="Strumenti sviluppatore"
            subtitle="Solo nella versione di prova"
            onPress={() => router.push('/impostazioni/sviluppatore')}
          />
        ) : null}
      </View>

      <AppText variant="caption">I dati restano solo su questo telefono: fai un backup ogni tanto.</AppText>
    </Screen>
  );
}
