/**
 * Impostazioni (SPEC.md §6.1, §6.2 S12): veicoli, backup, esporta (report PDF e tabelle per Excel, una
 * voce sola dalla v1.1), notifiche,
 * sicurezza, tema (come il telefono, chiaro o scuro: v1.1), informazioni.
 */
import { router } from 'expo-router';
import { View } from 'react-native';

import { AppText, ListRow, Screen, SectionTitle } from '@/components/ui';
import { lockDelayLabel } from '@/domain/lock';
import { describeThemePreference } from '@/domain/theme';
import { useLock } from '@/security/lock';
import { useThemePreference } from '@/theme/preference';
import { useAppState } from '@/state/app-state';

export default function SettingsScreen() {
  const { vehicles } = useAppState();
  const lock = useLock();
  const theme = useThemePreference();
  return (
    <Screen>
      <View>
        <SectionTitle>Dati</SectionTitle>
        <ListRow
          icon="directions_car"
          title="Auto"
          subtitle={`${vehicles.length} auto · aggiungi, modifica, archivia`}
          onPress={() => router.push('/veicoli')}
        />
        <ListRow
          icon="category"
          title="Gruppi"
          subtitle="Il colore di ogni gruppo, sposta i lavori, crea i tuoi gruppi"
          onPress={() => router.push('/impostazioni/gruppi')}
        />
        <ListRow
          icon="backup"
          title="Backup e ripristino"
          subtitle="File ZIP con dati e foto, Google Drive"
          onPress={() => router.push('/impostazioni/backup')}
        />
        <ListRow
          icon="ios_share"
          title="Esporta"
          subtitle="Report PDF o tabelle per Excel"
          onPress={() => router.push('/impostazioni/esportazioni')}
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
        <ListRow
          icon="lock"
          title="Sicurezza"
          subtitle={lock.enabled ? `Blocco con impronta o PIN attivo · dopo ${lockDelayLabel(lock.delaySeconds)}` : 'Blocco con impronta o PIN disattivo'}
          onPress={() => router.push('/impostazioni/sicurezza')}
        />
        <ListRow
          icon="dark_mode"
          title="Tema"
          subtitle={describeThemePreference(theme.preference)}
          onPress={() => router.push('/impostazioni/tema')}
        />
      </View>

      <View>
        <SectionTitle>App</SectionTitle>
        <ListRow icon="info" title="Informazioni" subtitle="Versione, novità, tutorial e feedback" onPress={() => router.push('/impostazioni/informazioni')} />
        {__DEV__ ? (
          <ListRow
            icon="construction"
            title="Strumenti sviluppatore"
            subtitle="Solo nella versione di prova"
            onPress={() => router.push('/impostazioni/sviluppatore')}
          />
        ) : null}
      </View>

      <AppText variant="caption">I dati restano sul telefono, a meno che sia tu a mandarli fuori. Fai un backup ogni tanto.</AppText>
    </Screen>
  );
}
