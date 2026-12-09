/**
 * «+ Manutenzione» (v1.1, SPEC P48, PROGETTO-SCADENZE-09-12-2026): le manutenzioni consigliate per
 * l'auto che non ha ancora (domain/standard-plans.ts, suggestedPlans), con l'intervallo.
 * Toccandone una si apre il modulo già compilato; in fondo «Non c'è? Creane una» apre il modulo vuoto
 * e, se ci sono altre auto, «Copia da un'altra auto» (spostato qui dal fondo delle Scadenze il
 * 09/12/2026, scelta dell'utente).
 */
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText, Button, Icon, Screen, SectionTitle } from '@/components/ui';
import { CategoryBubble } from '@/components/visuals';
import { listPlans } from '@/db/plans';
import { useDb } from '@/db/provider';
import { describeInterval } from '@/domain/plan';
import { suggestedPlans, type StandardPlan } from '@/domain/standard-plans';
import { useAppState } from '@/state/app-state';
import { SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

export default function AddPlanScreen() {
  const db = useDb();
  const palette = usePalette();
  const { selectedVehicle, vehicles } = useAppState();
  const [suggested, setSuggested] = useState<StandardPlan[] | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (!selectedVehicle) return;
      let active = true;
      listPlans(db, selectedVehicle.id)
        .then((plans) => {
          if (!active) return;
          setSuggested(suggestedPlans(selectedVehicle.fuelType, selectedVehicle, plans));
        })
        .catch(() => active && setSuggested([]));
      return () => {
        active = false;
      };
    }, [db, selectedVehicle]),
  );

  if (!selectedVehicle) {
    return (
      <Screen>
        <AppText>Nessun veicolo attivo: aggiungine uno dalla Home.</AppText>
      </Screen>
    );
  }
  if (!suggested) return <Screen>{null}</Screen>;

  return (
    <Screen>
      {suggested.length > 0 ? (
        <View>
          <SectionTitle>{`Consigliate per ${selectedVehicle.name}`}</SectionTitle>
          {suggested.map((plan) => (
            <Pressable
              key={plan.key}
              accessibilityRole="button"
              accessibilityLabel={`${plan.name}, ${describeInterval(plan)}`}
              onPress={() => router.push({ pathname: '/piano/nuovo', params: { consigliata: plan.key } })}
              android_ripple={{ color: palette.surfaceAlt }}
              style={[styles.row, { borderBottomColor: palette.border }]}>
              <CategoryBubble category={plan.category} templateItemKey={plan.key} />
              <View style={styles.text}>
                <AppText style={styles.title}>{plan.name}</AppText>
                <AppText variant="caption">{describeInterval(plan)}</AppText>
              </View>
              <Icon name="chevron_right" color={palette.textSecondary} />
            </Pressable>
          ))}
        </View>
      ) : (
        <AppText color={palette.textSecondary}>Hai già tutte le manutenzioni consigliate per questa auto.</AppText>
      )}
      <AppText variant="caption">I valori sono indicativi: confrontali con il libretto, li puoi sempre cambiare.</AppText>
      <Button label="Non c'è? Creane una" icon="add" variant="secondary" onPress={() => router.push('/piano/nuovo')} />
      {vehicles.some((v) => v.id !== selectedVehicle.id) ? (
        <Button label="Copia da un'altra auto" icon="content_copy" variant="ghost" onPress={() => router.push('/piano/copia')} />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    paddingVertical: SPACING.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  text: { flex: 1, gap: 2 },
  title: { fontWeight: '600' },
});
