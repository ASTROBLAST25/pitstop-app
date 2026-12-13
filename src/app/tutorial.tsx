/**
 * Tutorial (v1.2, SPEC.md P60): 5 pagine da scorrere (Home, Interventi, Scadenze, Rifornimenti,
 * Costi), ognuna con icona colorata, titolo e testo, come la pagina "Novità".
 * - "Salta" in alto, "Avanti" in basso; all'ultima pagina "Inizia". Si può anche scorrere col dito.
 * - Si apre da solo una volta (dopo il primo avvio o dopo un aggiornamento, sotto le Novità) e da
 *   Impostazioni → Informazioni, "Rivedi il tutorial". Aprendolo conta già come visto: se si esce
 *   con Indietro non ricompare.
 */
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, useWindowDimensions, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText, Button } from '@/components/ui';
import { IconBubble } from '@/components/visuals';
import { setSetting, SETTING_KEYS } from '@/db/settings';
import { useDb } from '@/db/provider';
import { TUTORIAL_PAGES, type TutorialPage } from '@/domain/tutorial';
import { RADIUS, SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

export default function TutorialScreen() {
  const db = useDb();
  const palette = usePalette();
  const { width } = useWindowDimensions();
  const list = useRef<FlatList<TutorialPage>>(null);
  const [index, setIndex] = useState(0);
  const last = index === TUTORIAL_PAGES.length - 1;

  useEffect(() => {
    setSetting(db, SETTING_KEYS.tutorialSeen, true).catch(() => undefined);
  }, [db]);

  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

  const next = () => {
    if (last) {
      close();
      return;
    }
    list.current?.scrollToIndex({ index: index + 1, animated: true });
    setIndex(index + 1);
  };

  // Il numero della pagina segue lo scorrimento (anche quando si lascia il dito senza slancio).
  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const page = Math.round(event.nativeEvent.contentOffset.x / width);
    setIndex(Math.max(0, Math.min(TUTORIAL_PAGES.length - 1, page)));
  };

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: palette.background }]} edges={['top', 'bottom']}>
      <View style={styles.top}>
        <AppText variant="caption">{`${index + 1} di ${TUTORIAL_PAGES.length}`}</AppText>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Salta il tutorial"
          onPress={close}
          hitSlop={12}
          style={styles.skip}>
          <AppText color={palette.primary} style={styles.skipText}>
            Salta
          </AppText>
        </Pressable>
      </View>

      <FlatList
        ref={list}
        data={TUTORIAL_PAGES}
        keyExtractor={(page) => page.key}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onScroll={onScroll}
        scrollEventThrottle={32}
        getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
        renderItem={({ item }) => (
          <View style={[styles.page, { width }]}>
            <IconBubble icon={item.icon} color={palette.accents[item.accent]} size={112} />
            <AppText variant="title" style={styles.center}>
              {item.title}
            </AppText>
            <AppText color={palette.textSecondary} style={[styles.center, styles.text]}>
              {item.text}
            </AppText>
          </View>
        )}
      />

      <View style={styles.dots} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {TUTORIAL_PAGES.map((page, i) => (
          <View
            key={page.key}
            style={[styles.dot, { backgroundColor: i === index ? palette.primary : palette.border }, i === index && styles.dotActive]}
          />
        ))}
      </View>
      <View style={styles.footer}>
        <Button label={last ? 'Inizia' : 'Avanti'} icon={last ? 'check' : 'arrow_forward'} onPress={next} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm,
  },
  skip: { paddingVertical: SPACING.sm, paddingHorizontal: SPACING.sm, minHeight: 48, justifyContent: 'center' },
  skipText: { fontWeight: '600' },
  page: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: SPACING.lg, paddingHorizontal: SPACING.xl },
  center: { textAlign: 'center' },
  text: { fontSize: 17, lineHeight: 25 },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: SPACING.sm, paddingVertical: SPACING.md },
  dot: { width: 8, height: 8, borderRadius: RADIUS.pill },
  dotActive: { width: 24 },
  footer: { paddingHorizontal: SPACING.lg, paddingBottom: SPACING.lg },
});
