/**
 * Categorie di interventi e piani (v1.1, SPEC.md §6.2 "Categorie", P36): le tue (da aggiungere,
 * rinominare, eliminare) e quelle già pronte, che restano fisse.
 */
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText, Button, Card, Icon, Screen } from '@/components/ui';
import { CategoryBubble } from '@/components/visuals';
import { categoryUseCounts } from '@/db/categories';
import { useDb } from '@/db/provider';
import { describeCategoryUse, MAX_CUSTOM_CATEGORIES } from '@/domain/categories';
import type { CategoryInfo } from '@/domain/service';
import { useAppState } from '@/state/app-state';
import { SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

type Counts = Map<string, { services: number; plans: number }>;

export default function CategoriesScreen() {
  const db = useDb();
  const palette = usePalette();
  const { categories, dataVersion } = useAppState();
  const [counts, setCounts] = useState<Counts>(new Map());

  useFocusEffect(
    useCallback(() => {
      let active = true;
      categoryUseCounts(db).then(
        (c) => active && setCounts(c),
        () => active && setCounts(new Map()),
      );
      return () => {
        active = false;
      };
      // dataVersion: ricarica dopo ogni modifica ai dati
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [db, dataVersion]),
  );

  const mine = categories.filter((c) => c.custom);
  const builtIn = categories.filter((c) => !c.custom);
  const use = (key: string) => {
    const c = counts.get(key);
    return describeCategoryUse(c?.services ?? 0, c?.plans ?? 0);
  };
  const full = mine.length >= MAX_CUSTOM_CATEGORIES;

  return (
    <Screen>
      <Card style={{ gap: SPACING.sm }}>
        <AppText variant="subtitle">Le tue categorie</AppText>
        {mine.length === 0 ? (
          <AppText color={palette.textSecondary}>
            Non ne hai ancora aggiunte. Per esempio: Lavaggio, Climatizzatore, Parcheggio, Accessori…
          </AppText>
        ) : (
          mine.map((c) => (
            <CategoryRow
              key={c.key}
              category={c}
              subtitle={use(c.key)}
              onPress={() => router.push({ pathname: '/impostazioni/categoria', params: { id: c.key } })}
            />
          ))
        )}
        <Button
          label="Nuova categoria"
          icon="add"
          onPress={() => router.push('/impostazioni/categoria')}
          disabled={full}
        />
        {full ? (
          <AppText variant="caption">{`Puoi avere al massimo ${MAX_CUSTOM_CATEGORIES} categorie tue.`}</AppText>
        ) : null}
      </Card>

      <Card style={{ gap: SPACING.sm }}>
        <AppText variant="subtitle">Già pronte</AppText>
        <AppText variant="caption">
          Queste non si possono cambiare. Se elimini una delle tue, i suoi interventi e piani passano ad «Altro».
        </AppText>
        {builtIn.map((c) => (
          <CategoryRow key={c.key} category={c} subtitle={use(c.key)} />
        ))}
      </Card>
    </Screen>
  );
}

function CategoryRow({ category, subtitle, onPress }: { category: CategoryInfo; subtitle: string; onPress?: () => void }) {
  const palette = usePalette();
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      disabled={!onPress}
      onPress={onPress}
      android_ripple={onPress ? { color: palette.surfaceAlt } : undefined}
      style={styles.row}>
      <CategoryBubble category={category.key} size={36} />
      <View style={styles.flex}>
        <AppText numberOfLines={1}>{category.label}</AppText>
        <AppText variant="caption">{subtitle}</AppText>
      </View>
      {onPress ? <Icon name="chevron_right" color={palette.muted} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md, paddingVertical: SPACING.xs },
  flex: { flex: 1 },
});
