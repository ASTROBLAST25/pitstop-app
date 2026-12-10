/**
 * Gruppi (v1.1, PROGETTO-LAVORI-10-12-2026; prima «Categorie», SPEC.md §6.2, P36 e P38).
 * Il colore lo dà il gruppo, l'icona è di ogni lavoro. In alto i gruppi che hanno lavori dell'auto
 * scelta, con i loro lavori; sotto gli altri gruppi. Toccando un gruppo se ne cambia il colore e se
 * ne spostano i lavori; toccando un lavoro si apre (da lì «Modifica» per l'icona).
 * Niente interruttori: dalla v1.1 tutti i gruppi si vedono nei moduli.
 */
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText, Button, Card, Icon, Screen } from '@/components/ui';
import { CategoryBubble } from '@/components/visuals';
import { listPlans } from '@/db/plans';
import { useDb } from '@/db/provider';
import { MAX_CUSTOM_CATEGORIES } from '@/domain/categories';
import type { MaintenancePlan } from '@/domain/plan';
import { visibleCategories, type CategoryInfo } from '@/domain/service';
import { useAppState } from '@/state/app-state';
import { accentColor } from '@/theme/accents';
import { SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

export default function GroupsScreen() {
  const db = useDb();
  const palette = usePalette();
  const { categories, dataVersion, selectedVehicle } = useAppState();
  const [plans, setPlans] = useState<MaintenancePlan[]>([]);

  useFocusEffect(
    useCallback(() => {
      if (!selectedVehicle) {
        setPlans([]);
        return;
      }
      let active = true;
      listPlans(db, selectedVehicle.id).then(
        (p) => active && setPlans(p),
        () => active && setPlans([]),
      );
      return () => {
        active = false;
      };
      // dataVersion: ricarica dopo ogni modifica ai dati
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [db, selectedVehicle?.id, dataVersion]),
  );

  const jobsOf = (key: string) => plans.filter((p) => p.category === key);
  const withJobs = categories.filter((c) => jobsOf(c.key).length > 0);
  // Gli altri: quelli adatti all'alimentazione dell'auto (le candele non servono al diesel…).
  const others = visibleCategories(categories, null, selectedVehicle?.fuelType ?? null).filter((c) => jobsOf(c.key).length === 0);
  const full = categories.filter((c) => c.custom).length >= MAX_CUSTOM_CATEGORIES;
  const openGroup = (c: CategoryInfo) => router.push({ pathname: '/impostazioni/gruppo', params: { id: c.key } });

  return (
    <Screen>
      <AppText variant="caption">
        {selectedVehicle
          ? `I lavori di «${selectedVehicle.name}», divisi per gruppo. Il colore del gruppo vale per tutti i suoi lavori: tocca un gruppo per cambiarlo o per spostare i lavori. L'icona invece la cambi dal lavoro.`
          : 'Il colore del gruppo vale per tutti i suoi lavori: tocca un gruppo per cambiarlo.'}
      </AppText>

      {withJobs.map((c) => (
        <Card key={c.key} style={styles.group}>
          <GroupHeader category={c} onPress={() => openGroup(c)} />
          {jobsOf(c.key).map((plan) => (
            <Pressable
              key={plan.id}
              accessibilityRole="button"
              onPress={() => router.push({ pathname: '/piano/[id]', params: { id: plan.id } })}
              android_ripple={{ color: palette.surfaceAlt }}
              style={[styles.job, { borderTopColor: palette.border }]}>
              <CategoryBubble category={plan.category} templateItemKey={plan.templateItemKey} icon={plan.icon} size={32} />
              <AppText style={styles.flex} numberOfLines={2}>
                {plan.name}
              </AppText>
              {plan.active ? null : <AppText variant="caption">disattivato</AppText>}
            </Pressable>
          ))}
        </Card>
      ))}

      {others.length > 0 ? (
        <Card style={{ gap: SPACING.xs }}>
          <AppText variant="subtitle">{withJobs.length > 0 ? 'Altri gruppi' : 'Gruppi'}</AppText>
          {selectedVehicle ? <AppText variant="caption">Nessun lavoro di questa auto è in questi gruppi.</AppText> : null}
          {others.map((c) => (
            <GroupHeader key={c.key} category={c} onPress={() => openGroup(c)} />
          ))}
        </Card>
      ) : null}

      <Button label="Nuovo gruppo" icon="add" variant="secondary" onPress={() => router.push('/impostazioni/gruppo')} disabled={full} />
      {full ? <AppText variant="caption">{`Puoi avere al massimo ${MAX_CUSTOM_CATEGORIES} gruppi tuoi.`}</AppText> : null}
    </Screen>
  );
}

/** Il pallino del colore, il nome e la freccia; «tuo» per i gruppi creati dall'utente. */
function GroupHeader({ category, onPress }: { category: CategoryInfo; onPress: () => void }) {
  const palette = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Gruppo ${category.label}`}
      onPress={onPress}
      android_ripple={{ color: palette.surfaceAlt }}
      style={styles.header}>
      <View style={[styles.dot, { backgroundColor: accentColor(category.accent, palette) }]} />
      <AppText style={[styles.flex, styles.bold]} numberOfLines={1}>
        {category.label}
      </AppText>
      {category.custom ? <AppText variant="caption">tuo</AppText> : null}
      <Icon name="chevron_right" color={palette.muted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  group: { gap: 0 },
  header: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md, minHeight: 48 },
  dot: { width: 18, height: 18, borderRadius: 9 },
  job: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    minHeight: 48,
    paddingVertical: SPACING.xs,
    paddingLeft: SPACING.xs,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  flex: { flex: 1 },
  bold: { fontWeight: '600' },
});
