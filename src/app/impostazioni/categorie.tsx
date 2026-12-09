/**
 * Categorie di interventi e piani (v1.1, SPEC.md §6.2 "Categorie", P36 e P38): le tue (da
 * aggiungere, cambiare, eliminare) e quelle già pronte, di cui si cambiano icona e colore
 * toccandole; con l'interruttore accanto si tolgono dai moduli (tranne "Altro").
 */
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';

import { notify } from '@/components/confirm';

import { AppText, Button, Card, Icon, Screen } from '@/components/ui';
import { CategoryBubble } from '@/components/visuals';
import { categoryUseCounts, setBuiltInCategoryHidden } from '@/db/categories';
import { useDb } from '@/db/provider';
import { describeCategoryUse, MAX_CUSTOM_CATEGORIES } from '@/domain/categories';
import { isBuiltInCategory, type CategoryInfo } from '@/domain/service';
import { useAppState } from '@/state/app-state';
import { SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

type Counts = Map<string, { services: number; plans: number }>;

export default function CategoriesScreen() {
  const db = useDb();
  const palette = usePalette();
  const { categories, dataVersion, refresh } = useAppState();
  const [busy, setBusy] = useState(false);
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

  const toggleHidden = async (category: CategoryInfo, show: boolean) => {
    if (busy || !isBuiltInCategory(category.key)) return;
    setBusy(true);
    try {
      await setBuiltInCategoryHidden(db, category.key, !show);
      await refresh();
    } catch (error) {
      notify('Modifica non salvata', error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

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
          Toccane una per cambiare icona e colore. Con l&apos;interruttore la togli dai moduli di interventi e manutenzioni: quelli
          che la usano già restano come sono. Se elimini una delle tue, i suoi interventi e manutenzioni passano ad «Altro».
        </AppText>
        {builtIn.map((c) => (
          <CategoryRow
            key={c.key}
            category={c}
            subtitle={c.hidden ? `Nascosta nei moduli · ${use(c.key)}` : use(c.key)}
            onPress={() => router.push({ pathname: '/impostazioni/categoria', params: { id: c.key } })}
            shown={c.key === 'altro' ? undefined : !c.hidden}
            onToggleShown={(show) => toggleHidden(c, show)}
            disabled={busy}
          />
        ))}
      </Card>
    </Screen>
  );
}

/**
 * Una categoria: toccandola si apre. `shown` (solo per quelle pronte, tranne "Altro"): l'interruttore
 * "nei moduli" a destra.
 */
function CategoryRow({
  category,
  subtitle,
  onPress,
  shown,
  onToggleShown,
  disabled = false,
}: {
  category: CategoryInfo;
  subtitle: string;
  onPress: () => void;
  shown?: boolean;
  onToggleShown?: (show: boolean) => void;
  disabled?: boolean;
}) {
  const palette = usePalette();
  return (
    <View style={styles.row}>
      <Pressable
        accessibilityRole="button"
        onPress={onPress}
        android_ripple={{ color: palette.surfaceAlt }}
        style={[styles.rowMain, { opacity: category.hidden ? 0.6 : 1 }]}>
        <CategoryBubble category={category.key} size={36} />
        <View style={styles.flex}>
          <AppText numberOfLines={1}>{category.label}</AppText>
          <AppText variant="caption">{subtitle}</AppText>
        </View>
        {shown === undefined ? <Icon name="chevron_right" color={palette.muted} /> : null}
      </Pressable>
      {shown !== undefined && onToggleShown ? (
        <Switch
          accessibilityLabel={`${category.label} nei moduli`}
          value={shown}
          disabled={disabled}
          onValueChange={onToggleShown}
          trackColor={{ false: palette.border, true: `${palette.primary}66` }}
          thumbColor={shown ? palette.primary : palette.textSecondary}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  rowMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: SPACING.md, paddingVertical: SPACING.xs },
  flex: { flex: 1 },
});
