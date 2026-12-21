/**
 * Riga "N voci senza data · Completa" (v1.1, SPEC.md P49): in fondo alle Scadenze e, dal 09/12/2026
 * (scelta dell'utente), anche nella Home al posto del riquadro con il pulsante, così le due schede
 * si somigliano. Apre la procedura che chiede le date (configura/[vehicleId]).
 */
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText, Card, Icon } from '@/components/ui';
import { SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

/** `from`: la scheda da cui si apre, dove la procedura riporta alla fine (21/12/2026). */
export function UndatedCard({ title, caption, vehicleId, from }: { title: string; caption: string; vehicleId: string; from: 'home' | 'scadenze' }) {
  const palette = usePalette();
  return (
    <Card>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${title}. ${caption}. Completa`}
        onPress={() => router.push({ pathname: '/configura/[vehicleId]', params: { vehicleId, da: from } })}
        style={styles.undated}>
        <View style={[styles.question, { backgroundColor: palette.surfaceAlt }]}>
          <Icon name="question_mark" size={18} color={palette.muted} />
        </View>
        <View style={styles.flex}>
          <AppText style={styles.bold}>{title}</AppText>
          <AppText variant="caption">{caption}</AppText>
        </View>
        <AppText color={palette.primary} style={styles.bold}>
          Completa
        </AppText>
        <Icon name="chevron_right" color={palette.primary} />
      </Pressable>
    </Card>
  );
}

const styles = StyleSheet.create({
  undated: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md, minHeight: 48 },
  question: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  bold: { fontWeight: '600' },
  flex: { flex: 1 },
});
