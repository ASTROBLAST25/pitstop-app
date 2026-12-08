/**
 * Impostazioni (SPEC.md §6.1, §6.2 S12): veicoli, backup, esportazione CSV, report PDF (v1.1), notifiche,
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
          title="Veicoli"
          subtitle={`${vehicles.length} ${vehicles.length === 1 ? 'veicolo' : 'veicoli'} · aggiungi, modifica, archivia`}
          onPress={() => router.push('/veicoli')}
        />
        <ListRow
          icon="category"
          title="Categorie"
          subtitle="Aggiungi le tue, cambia icone e colori, nascondi quelle che non usi"
          onPress={() => router.push('/impostazioni/categorie')}
        />
        <ListRow
          icon="backup"
          title="Backup e ripristino"
          subtitle="File ZIP con dati e foto, Google Drive"
          onPress={() => router.push('/impostazioni/backup')}
        />
        <ListRow
          icon="table_view"
          title="Esporta CSV"
          subtitle="Tabelle da aprire con Excel"
          onPress={() => router.push('/impostazioni/esporta')}
        />
        <ListRow
          icon="picture_as_pdf"
          title="Report PDF"
          subtitle="Storico di un veicolo da salvare, stampare o inviare"
          onPress={() => router.push('/impostazioni/report')}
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
