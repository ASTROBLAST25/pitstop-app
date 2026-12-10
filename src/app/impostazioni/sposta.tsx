/**
 * «Sposta» un lavoro in un altro gruppo (v1.1, «Gruppi», PROGETTO-LAVORI-10-12-2026).
 * Il lavoro prende il colore del gruppo nuovo e tiene la sua icona; gli interventi già registrati
 * restano nel loro gruppo. Si propongono i gruppi adatti all'alimentazione dell'auto, più quello
 * di adesso.
 */
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { notify } from '@/components/confirm';
import { AppText, Card, Icon, Screen } from '@/components/ui';
import { getPlan, movePlanToGroup } from '@/db/plans';
import { useDb } from '@/db/provider';
import type { MaintenancePlan } from '@/domain/plan';
import { visibleCategories, type CategoryInfo } from '@/domain/service';
import { useAppState, useCategoryInfo } from '@/state/app-state';
import { accentColor, iconToStore, planIcon } from '@/theme/accents';
import { SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

export default function MoveJobScreen() {
  const { piano } = useLocalSearchParams<{ piano?: string }>();
  const db = useDb();
  const palette = usePalette();
  const { categories, vehicles, refresh } = useAppState();
  const categoryOf = useCategoryInfo();
  const [plan, setPlan] = useState<MaintenancePlan | null>(null);
  const [missing, setMissing] = useState(false);
  const [saving, setSaving] = useState(false);
  const noPlan = typeof piano !== 'string' || !piano;

  useEffect(() => {
    if (typeof piano !== 'string' || !piano) return;
    let active = true;
    getPlan(db, piano).then(
      (p) => {
        if (!active) return;
        if (p) setPlan(p);
        else setMissing(true);
      },
      () => active && setMissing(true),
    );
    return () => {
      active = false;
    };
  }, [db, piano]);

  if (missing || noPlan) {
    return (
      <Screen>
        <AppText>Questo lavoro non esiste più.</AppText>
      </Screen>
    );
  }
  if (!plan) return <Screen>{null}</Screen>;

  const fuel = vehicles.find((v) => v.id === plan.vehicleId)?.fuelType ?? null;
  const choices = visibleCategories(categories, plan.category, fuel);

  const move = async (group: CategoryInfo) => {
    if (saving) return;
    if (group.key === plan.category) {
      router.back();
      return;
    }
    setSaving(true);
    try {
      // Il lavoro tiene l'icona che ha adesso, anche se era quella del gruppo di prima.
      const icon = planIcon(plan, categoryOf);
      await movePlanToGroup(db, plan.id, group.key, iconToStore(icon, { category: group.key, templateItemKey: plan.templateItemKey }, categoryOf));
      await refresh();
      router.back();
    } catch (error) {
      notify('Lavoro non spostato', error instanceof Error ? error.message : String(error));
      setSaving(false);
    }
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Sposta il lavoro' }} />
      <AppText variant="subtitle">{`Sposta «${plan.name}» in:`}</AppText>
      <Card style={{ gap: 0 }}>
        {choices.map((group, index) => {
          const current = group.key === plan.category;
          return (
            <Pressable
              key={group.key}
              accessibilityRole="radio"
              accessibilityState={{ selected: current, disabled: saving }}
              disabled={saving}
              onPress={() => move(group)}
              android_ripple={{ color: palette.surfaceAlt }}
              style={[styles.row, { borderBottomColor: palette.border }, index === choices.length - 1 && styles.lastRow]}>
              <View style={[styles.dot, { backgroundColor: accentColor(group.accent, palette) }]} />
              <AppText style={styles.flex} numberOfLines={1}>
                {group.label}
              </AppText>
              {current ? (
                <>
                  <AppText variant="caption">adesso</AppText>
                  <Icon name="check" color={palette.primary} />
                </>
              ) : null}
            </Pressable>
          );
        })}
      </Card>
      <AppText variant="caption">
        Il lavoro prende il colore del gruppo nuovo e tiene la sua icona. Gli interventi già registrati restano nel loro gruppo.
      </AppText>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    minHeight: 52,
    paddingVertical: SPACING.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  lastRow: { borderBottomWidth: 0 },
  dot: { width: 20, height: 20, borderRadius: 10 },
  flex: { flex: 1 },
});
