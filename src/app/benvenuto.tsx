/**
 * Primo avvio, passo 1: benvenuto (SPEC.md §6.2, S0).
 * Dopo il primo veicolo, con il modello, segue la procedura guidata (configura/[vehicleId]).
 * La spiegazione delle notifiche e la richiesta del permesso arriveranno con la fase 4.
 */
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText, Button, Icon, type IconName } from '@/components/ui';
import { APP_NAME } from '@/domain/app-name';
import { SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

const POINTS: { icon: IconName; text: string }[] = [
  { icon: 'build', text: 'Registra interventi, scadenze, rifornimenti e costi delle tue auto.' },
  { icon: 'event', text: 'Ricevi un avviso prima di tagliandi, revisione, bollo e assicurazione.' },
  { icon: 'lock', text: 'PitStop non ha server e non ti chiede di registrarti. I dati restano sul telefono, a meno che sia tu a mandarli fuori (per esempio con un backup o con Google Drive).' },
];

export default function WelcomeScreen() {
  const palette = usePalette();
  return (
    <SafeAreaView style={[styles.container, { backgroundColor: palette.background }]}>
      <View style={styles.hero}>
        <Icon name="directions_car" size={72} color={palette.primary} />
        <AppText variant="big" style={styles.center}>
          {`Benvenuto in ${APP_NAME}`}
        </AppText>
      </View>
      <View style={styles.points}>
        {POINTS.map((point) => (
          <View key={point.icon} style={styles.point}>
            <Icon name={point.icon} color={palette.primary} />
            <AppText style={styles.pointText}>{point.text}</AppText>
          </View>
        ))}
      </View>
      <View style={styles.actions}>
        <Button label="Aggiungi la tua auto" icon="add" onPress={() => router.push('/primo-veicolo')} />
        {/* Dopo una reinstallazione o su un telefono nuovo: si recupera tutto senza creare un veicolo. */}
        <Button label="Ho già un backup" icon="restore" variant="ghost" onPress={() => router.push('/impostazioni/backup')} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: SPACING.xl, justifyContent: 'space-between' },
  hero: { alignItems: 'center', gap: SPACING.lg, marginTop: SPACING.xxl },
  center: { textAlign: 'center' },
  points: { gap: SPACING.lg },
  point: { flexDirection: 'row', gap: SPACING.md, alignItems: 'flex-start' },
  pointText: { flex: 1 },
  actions: { gap: SPACING.sm },
});
