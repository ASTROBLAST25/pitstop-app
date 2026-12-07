/**
 * Spiegazione delle notifiche, mostrata una volta alla fine del primo avvio (SPEC.md §6.3):
 * prima si spiega a cosa servono, poi si chiede il permesso di Android.
 * Si apre dalla Home se il permesso non è mai stato chiesto. Si può chiedere di nuovo
 * dalla schermata Notifiche delle Impostazioni.
 */
import { router } from 'expo-router';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText, Button, Icon, Screen } from '@/components/ui';
import { useDb } from '@/db/provider';
import { setSetting, SETTING_KEYS } from '@/db/settings';
import { APP_NAME } from '@/domain/app-name';
import { useNotificationPermission } from '@/notifications/use-permission';
import { SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

export default function NotificationIntroScreen() {
  const db = useDb();
  const palette = usePalette();
  const { activate } = useNotificationPermission();

  // Segnata come vista appena si apre: anche uscendo con "Indietro" non ricompare.
  useEffect(() => {
    setSetting(db, SETTING_KEYS.notificationIntroShown, true).catch(() => undefined);
  }, [db]);

  const close = async (allow: boolean) => {
    if (allow) await activate();
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  return (
    <Screen>
      <View style={styles.hero}>
        <Icon name="notifications_active" size={56} color={palette.primary} />
        <AppText variant="title" style={styles.center}>
          Vuoi gli avvisi delle scadenze?
        </AppText>
      </View>
      <AppText>
        {APP_NAME} può avvisarti, verso le 9:00, quando si avvicina una scadenza (revisione, assicurazione, bollo, tagliando…),
        quando una è superata e quando è ora di aggiornare i km.
      </AppText>
      <AppText>Al massimo una notifica al giorno. Tutto resta sul telefono: non serve internet.</AppText>
      <AppText color={palette.textSecondary}>
        Se scegli &quot;Non ora&quot;, vedrai le scadenze solo aprendo l&apos;app. Potrai attivare gli avvisi quando vuoi da
        Impostazioni → Notifiche.
      </AppText>
      <Button label="Consenti le notifiche" icon="notifications" onPress={() => close(true)} />
      <Button label="Non ora" variant="ghost" onPress={() => close(false)} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', gap: SPACING.md, paddingVertical: SPACING.lg },
  center: { textAlign: 'center' },
});
