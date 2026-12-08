/**
 * Schermata di blocco (SPEC.md §6.2 S18): sta davanti a tutto finché l'app è bloccata.
 * La navigazione resta sotto, intatta: dopo lo sblocco si torna dov'eri.
 * Il tasto Indietro non fa niente, così non si chiudono di nascosto le schermate sotto.
 */
import { Image } from 'expo-image';
import { useEffect } from 'react';
import { BackHandler, StyleSheet, View } from 'react-native';

import { APP_NAME } from '@/domain/app-name';
import { useLock } from '@/security/lock';
import { SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

import { AppText, Button } from './ui';

export function LockScreen() {
  const { locked, unlock } = useLock();
  const palette = usePalette();

  useEffect(() => {
    if (!locked) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => subscription.remove();
  }, [locked]);

  if (!locked) return null;
  return (
    <View accessibilityViewIsModal style={[StyleSheet.absoluteFill, styles.screen, { backgroundColor: palette.background }]}>
      <Image source={require('@/assets/images/icon.png')} style={styles.logo} accessibilityIgnoresInvertColors />
      <View style={styles.texts}>
        <AppText variant="title">{APP_NAME}</AppText>
        <AppText color={palette.textSecondary}>App bloccata</AppText>
      </View>
      <View style={styles.button}>
        <Button label="Sblocca" icon="lock_open" onPress={unlock} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { alignItems: 'center', justifyContent: 'center', gap: SPACING.xl, padding: SPACING.xl },
  logo: { width: 96, height: 96, borderRadius: 22 },
  texts: { alignItems: 'center', gap: SPACING.xs },
  button: { alignSelf: 'stretch' },
});
