/**
 * Struttura principale dell'app (SPEC.md §6.1).
 *
 * Ordine: database → tema scelto → stato dell'app → blocco → navigazione.
 * Se il blocco con impronta o PIN è attivo, la schermata di blocco sta davanti a tutto (S18).
 * Finché il primo avvio non è completato si vedono solo "benvenuto" e "primo-veicolo";
 * dopo, solo le schede e le altre schermate (Stack.Protected). La procedura guidata
 * "configura" è fuori dai due gruppi: serve sia al primo avvio sia dalla scheda Scadenze.
 * Anche Backup e Ripristina da Drive sono fuori: dal benvenuto si può ripristinare un backup.
 */
import { DarkTheme, DefaultTheme, ThemeProvider, usePathname } from 'expo-router';
import { Stack } from 'expo-router/stack';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { StyleSheet, useColorScheme, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { useBackgroundWork } from '@/background/hooks';
import { useAutoDriveBackup, useStartupNotice } from '@/backup/hooks';
import { DialogHost } from '@/components/dialog-host';
import { LockScreen } from '@/components/lock-screen';
import { AppText } from '@/components/ui';
import { DatabaseProvider } from '@/db/provider';
import { useNotificationSync, useNotificationTap } from '@/notifications/hooks';
import { LockProvider, useLock } from '@/security/lock';
import { AppStateProvider, useAppState } from '@/state/app-state';
import { SPACING } from '@/theme/colors';
import { installErrorLogger, setCurrentScreen } from '@/storage/error-log';
import { ThemePreferenceProvider, useThemePreference } from '@/theme/preference';
import { usePalette } from '@/theme/use-palette';

SplashScreen.preventAutoHideAsync();
// Registro degli errori (v1.4, P65): attivo prima di tutto il resto.
installErrorLogger();

export default function RootLayout() {
  const scheme = useColorScheme();
  const palette = usePalette();
  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  const navigationTheme = {
    ...base,
    colors: {
      ...base.colors,
      primary: palette.primary,
      background: palette.background,
      card: palette.surface,
      text: palette.text,
      border: palette.border,
    },
  };

  return (
    <GestureHandlerRootView style={styles.root}>
      <ThemeProvider value={navigationTheme}>
        <StatusBar style="auto" />
        <DatabaseProvider>
          <ThemePreferenceProvider>
            <AppStateProvider>
              <LockProvider>
                <RootNavigator />
              </LockProvider>
            </AppStateProvider>
          </ThemePreferenceProvider>
        </DatabaseProvider>
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
});

function RootNavigator() {
  const { ready, loadError, onboardingDone } = useAppState();
  const lock = useLock();
  const theme = useThemePreference();
  const palette = usePalette();
  // La schermata iniziale resta finché non si sa se l'app è bloccata (niente dati intravisti)
  // e quale tema usare (niente lampo del tema sbagliato).
  const started = ready && lock.loaded && theme.loaded;
  // Schermata aperta: va nel registro degli errori se qualcosa si rompe.
  const pathname = usePathname();
  useEffect(() => setCurrentScreen(pathname), [pathname]);
  // Notifiche delle scadenze: riprogrammazione e apertura della scheda Scadenze al tocco.
  useNotificationSync();
  useNotificationTap();
  useAutoDriveBackup();
  useBackgroundWork();
  useStartupNotice();

  useEffect(() => {
    if (started) SplashScreen.hideAsync();
  }, [started]);

  if (!started) return null;

  if (loadError) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', padding: SPACING.xl, gap: SPACING.md, backgroundColor: palette.background }}>
        <AppText variant="title">Errore nel leggere i dati</AppText>
        <AppText>{loadError}</AppText>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      {/* Con l'app bloccata, le schermate sotto non si raggiungono neanche con TalkBack. */}
      <View style={styles.root} importantForAccessibility={lock.locked ? 'no-hide-descendants' : 'auto'}>
        <Stack screenOptions={{ contentStyle: { backgroundColor: palette.background } }}>
          <Stack.Protected guard={!onboardingDone}>
            <Stack.Screen name="benvenuto" options={{ headerShown: false }} />
            <Stack.Screen name="primo-veicolo" options={{ title: 'La tua auto' }} />
          </Stack.Protected>
          <Stack.Protected guard={onboardingDone}>
            <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
            <Stack.Screen name="selettore-veicolo" options={{ title: "Scegli l'auto", presentation: 'modal' }} />
            <Stack.Screen name="impostazioni/index" options={{ title: 'Impostazioni' }} />
            <Stack.Screen name="impostazioni/informazioni" options={{ title: 'Informazioni' }} />
            <Stack.Screen name="novita" options={{ title: 'Novità' }} />
            <Stack.Screen name="aggiornamento" options={{ title: 'Aggiornamento' }} />
            <Stack.Screen name="tutorial" options={{ headerShown: false }} />
            <Stack.Screen name="suggerimento" options={{ title: 'Feedback' }} />
            <Stack.Screen name="errori" options={{ title: 'Errori registrati' }} />
            <Stack.Screen name="scorciatoia/[azione]" options={{ headerShown: false, animation: 'none' }} />
            <Stack.Screen name="foto-auto" options={{ title: "Foto dell'auto" }} />
            <Stack.Screen name="impostazioni/sviluppatore" options={{ title: 'Strumenti sviluppatore' }} />
            <Stack.Screen name="impostazioni/notifiche" options={{ title: 'Notifiche' }} />
            <Stack.Screen name="impostazioni/sicurezza" options={{ title: 'Sicurezza' }} />
            <Stack.Screen name="impostazioni/tema" options={{ title: 'Tema' }} />
            <Stack.Screen name="impostazioni/esportazioni" options={{ title: 'Esporta' }} />
            <Stack.Screen name="impostazioni/esporta" options={{ title: 'Tabelle per Excel' }} />
            <Stack.Screen name="impostazioni/report" options={{ title: 'Report PDF' }} />
            <Stack.Screen name="impostazioni/gruppi" options={{ title: 'Gruppi' }} />
            <Stack.Screen name="impostazioni/gruppo" options={{ title: 'Gruppo' }} />
            <Stack.Screen name="impostazioni/sposta" options={{ title: 'Sposta il lavoro' }} />
            <Stack.Screen name="notifiche-intro" options={{ title: 'Notifiche', presentation: 'modal' }} />
            {/* presentation esplicita: si aprono anche sopra il selettore dei veicoli, che è una finestra modale. */}
            <Stack.Screen name="veicoli/index" options={{ title: 'Auto', presentation: 'card' }} />
            <Stack.Screen name="veicoli/nuovo" options={{ title: 'Nuova auto', presentation: 'card' }} />
            <Stack.Screen name="veicoli/[id]" options={{ title: 'Modifica auto', presentation: 'card' }} />
            <Stack.Screen name="scheda/[vehicleId]" options={{ title: 'Scheda tecnica' }} />
            <Stack.Screen name="scheda/modifica" options={{ title: 'Modifica la scheda' }} />
            <Stack.Screen name="scheda/condividi" options={{ title: 'Condividi la scheda' }} />
            <Stack.Screen name="intervento/nuovo" options={{ title: 'Nuovo intervento' }} />
            <Stack.Screen name="intervento/[id]" options={{ title: 'Intervento' }} />
            <Stack.Screen name="intervento/modifica/[id]" options={{ title: 'Modifica intervento' }} />
            <Stack.Screen name="rifornimento/nuovo" options={{ title: 'Nuovo rifornimento' }} />
            <Stack.Screen name="rifornimento/[id]" options={{ title: 'Rifornimento' }} />
            <Stack.Screen name="rifornimento/modifica/[id]" options={{ title: 'Modifica rifornimento' }} />
            <Stack.Screen name="rifornimento/prezzo" options={{ title: 'Prezzo al litro' }} />
            <Stack.Screen name="rifornimento/consumi" options={{ title: 'Consumi' }} />
            <Stack.Screen name="spese/[categoria]" options={{ title: 'Spese' }} />
            <Stack.Screen name="spesa-prevista" options={{ title: 'Spesa prevista' }} />
            <Stack.Screen name="anno" options={{ title: 'Il tuo anno' }} />
            <Stack.Screen name="km" options={{ title: 'Aggiorna km' }} />
            <Stack.Screen name="storico-km" options={{ title: 'Storico dei km' }} />
            <Stack.Screen name="piano/aggiungi" options={{ title: 'Nuova scadenza' }} />
            <Stack.Screen name="piano/nuovo" options={{ title: 'Nuova scadenza' }} />
            <Stack.Screen name="piano/[id]" options={{ title: 'Scadenza' }} />
            <Stack.Screen name="piano/modifica/[id]" options={{ title: 'Modifica la scadenza' }} />
            <Stack.Screen name="piano/copia" options={{ title: 'Copia le scadenze' }} />
            <Stack.Screen name="piano/icona" options={{ title: "Scegli l'icona" }} />
            <Stack.Screen name="tagliando/[vehicleId]" options={{ title: 'Tagliando' }} />
            <Stack.Screen name="tagliando/modifica" options={{ title: 'Modifica il tagliando' }} />
            <Stack.Screen name="scadenza/nuova" options={{ title: 'Nuova scadenza' }} />
            <Stack.Screen name="scadenza/altro" options={{ title: 'Altro' }} />
            <Stack.Screen name="scadenza/[id]" options={{ title: 'Scadenza' }} />
            <Stack.Screen name="scadenza/fatta/[id]" options={{ title: 'Pagata o fatta' }} />
            <Stack.Screen name="scadenza/modifica/[id]" options={{ title: 'Modifica la scadenza' }} />
            <Stack.Screen name="scadenza/pagamento/[id]" options={{ title: 'Modifica' }} />
            <Stack.Screen
              name="foto"
              options={{ headerShown: false, presentation: 'fullScreenModal', animation: 'fade', contentStyle: { backgroundColor: '#000000' } }}
            />
          </Stack.Protected>
          {/* Procedura guidata: fuori dai due gruppi, si usa sia al primo avvio sia dopo. */}
          <Stack.Screen name="configura/[vehicleId]" options={{ title: 'Ultima volta e scadenze', presentation: 'card' }} />
          {/* Backup: fuori dai due gruppi, si usa sia dal benvenuto sia dalle Impostazioni. */}
          <Stack.Screen name="impostazioni/backup" options={{ title: 'Backup e ripristino' }} />
          <Stack.Screen name="impostazioni/backup-drive" options={{ title: 'Ripristina da Drive' }} />
        </Stack>
      </View>
      <LockScreen />
      <DialogHost />
    </View>
  );
}
