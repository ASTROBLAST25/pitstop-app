/**
 * Novità (v1.1, SPEC.md §6.2 S21).
 *
 * - Dopo un aggiornamento (parametro "da", la versione già vista): le novità di tutte le versioni
 *   saltate, dalla più recente, e in fondo "Ho capito". Aprendola le novità contano già come
 *   viste: se si esce con Indietro non ricompare.
 * - Da Impostazioni → Informazioni (senza parametri): tutte le versioni, solo da leggere.
 *
 * Le voci sono solo da leggere (scelta dell'utente): toccarle non apre nulla.
 */
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText, Button, Card } from '@/components/ui';
import { IconBubble } from '@/components/visuals';
import { useDb } from '@/db/provider';
import { notesBetween, notesUpTo, type ReleaseNotes } from '@/domain/whats-new';
import { currentAppVersion, markWhatsNewSeen } from '@/state/whats-new';
import { SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

/** "1.1.0" → "1.1" (lo zero finale non serve all'utente). */
function shortVersion(version: string): string {
  return version.replace(/\.0$/, '');
}

export default function WhatsNewScreen() {
  const db = useDb();
  const palette = usePalette();
  const { da } = useLocalSearchParams<{ da?: string }>();
  const afterUpdate = typeof da === 'string' && da !== '';
  const current = currentAppVersion();
  const notes = afterUpdate ? notesBetween(da, current) : notesUpTo(current);

  useEffect(() => {
    if (afterUpdate) markWhatsNewSeen(db).catch(() => undefined);
  }, [afterUpdate, db]);

  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: palette.background }]} edges={['bottom']}>
      <ScrollView contentContainerStyle={styles.content}>
        {afterUpdate ? (
          <View style={styles.intro}>
            <AppText variant="title">{`PitStop è aggiornata alla versione\u00a0${shortVersion(current)}`}</AppText>
            <AppText color={palette.textSecondary}>Ecco cosa c&apos;è di nuovo.</AppText>
          </View>
        ) : null}
        {notes.map((release) => (
          <Release key={release.version} release={release} />
        ))}
        {notes.length === 0 ? <AppText color={palette.textSecondary}>Nessuna novità da mostrare.</AppText> : null}
      </ScrollView>
      {afterUpdate ? (
        <View style={[styles.footer, { borderTopColor: palette.border, backgroundColor: palette.surface }]}>
          <Button label="Ho capito" onPress={close} />
        </View>
      ) : null}
    </SafeAreaView>
  );
}

function Release({ release }: { release: ReleaseNotes }) {
  const palette = usePalette();
  return (
    <Card style={styles.release}>
      <AppText variant="subtitle">{`Versione ${shortVersion(release.version)}`}</AppText>
      {release.items.map((item, index) => (
        <View
          key={item.title}
          style={[styles.item, index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.border }]}>
          <IconBubble icon={item.icon} color={palette.accents[item.accent]} />
          <View style={styles.itemText}>
            <AppText style={styles.itemTitle}>{item.title}</AppText>
            <AppText variant="caption">{item.text}</AppText>
          </View>
        </View>
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { padding: SPACING.lg, gap: SPACING.lg },
  intro: { gap: SPACING.xs },
  release: { gap: 0 },
  item: { flexDirection: 'row', gap: SPACING.md, paddingVertical: SPACING.md, alignItems: 'flex-start' },
  itemText: { flex: 1, gap: 2 },
  itemTitle: { fontWeight: '600' },
  footer: { padding: SPACING.lg, borderTopWidth: StyleSheet.hairlineWidth },
});
