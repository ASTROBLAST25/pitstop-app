/**
 * Pagina del Tagliando (v1.1, SPEC.md P43): si apre toccando la riga "Tagliando" nelle Scadenze,
 * nella Home e nel widget, al posto della tendina.
 * - In alto il tagliando con lo stato, ogni quanto si fa e quando scade.
 * - I suoi pezzi divisi in "Si fa ogni volta" (a ogni tagliando) e "Solo quando tocca".
 * - "Ho fatto il tagliando" apre il nuovo intervento con il Tagliando già spuntato.
 * - "Sistema il tagliando" in fondo, solo se c'è qualcosa da sistemare.
 */
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { DueLine, StatusBadge } from '@/components/due-row';
import { AppText, Button, Card, Screen, SectionTitle } from '@/components/ui';
import { CategoryBubble } from '@/components/visuals';
import { nextDueSummary, type PlanDue, type TagliandoDue } from '@/db/dues';
import { useDb } from '@/db/provider';
import { loadTagliandoFixes } from '@/db/tagliando';
import { describeInterval } from '@/domain/plan';
import { explainPlan } from '@/domain/schedule';
import { hasTagliandoFixes } from '@/domain/tagliando';
import { useAppState } from '@/state/app-state';
import { useVehicleDues } from '@/state/use-dues';
import { SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

/** true se il pezzo scade insieme al tagliando (stessa data e stessi km). */
function sameAsTagliando(item: PlanDue, tagliando: PlanDue): boolean {
  return item.schedule.dueDate === tagliando.schedule.dueDate && item.schedule.dueKm === tagliando.schedule.dueKm;
}

export default function TagliandoScreen() {
  const db = useDb();
  const palette = usePalette();
  const { vehicleId } = useLocalSearchParams<{ vehicleId: string }>();
  const { vehicles, dataVersion } = useAppState();
  const vehicle = vehicles.find((v) => v.id === vehicleId) ?? null;
  const { dues, error } = useVehicleDues(vehicle?.id ?? null);
  const [canFix, setCanFix] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      if (vehicle) {
        loadTagliandoFixes(db, vehicle).then(
          (fixes) => active && setCanFix(hasTagliandoFixes(fixes)),
          () => undefined,
        );
      }
      return () => {
        active = false;
      };
      // dataVersion: ricarica dopo ogni modifica ai dati
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [db, vehicle, dataVersion]),
  );

  if (error) {
    return (
      <Screen>
        <AppText>{error}</AppText>
      </Screen>
    );
  }
  if (!vehicle || !dues) return <Screen>{null}</Screen>;
  const group = dues.tagliando;
  if (!group) {
    return (
      <Screen>
        <AppText>Questa auto non ha un tagliando attivo.</AppText>
      </Screen>
    );
  }

  const { tagliando, members } = group;
  const due: TagliandoDue = { kind: 'tagliando', id: tagliando.id, group, status: group.lead.status, date: group.lead.date, kmLeft: group.lead.kmLeft };
  const everyTime = members.filter((m) => m.plan.serviceSlot === 'ogni');
  const whenDue = members.filter((m) => m.plan.serviceSlot === 'alterno');
  const open = (id: string) => router.push({ pathname: '/piano/[id]', params: { id } });

  const list = (title: string, items: PlanDue[]) =>
    items.length === 0 ? null : (
      <View>
        <SectionTitle>{title}</SectionTitle>
        {items.map((item) => (
          <DueLine
            key={item.id}
            due={item}
            today={dues.today}
            subtitle={
              item.plan.serviceSlot === 'ogni' && item.status !== 'da_completare' && sameAsTagliando(item, tagliando)
                ? 'con il tagliando'
                : undefined
            }
            onPress={() => open(item.id)}
          />
        ))}
      </View>
    );

  return (
    <Screen>
      <Card>
        <View style={styles.titleRow}>
          <CategoryBubble category={tagliando.plan.category} templateItemKey={tagliando.plan.templateItemKey} size={48} />
          <AppText variant="title" style={styles.flex}>
            Tagliando
          </AppText>
          <StatusBadge status={due.status} dueToday={group.lead.schedule.dueToday} />
        </View>
        <AppText color={palette.textSecondary}>{describeInterval(tagliando.plan).replace(/^o/, 'O')}</AppText>
        <AppText>{explainPlan(tagliando.schedule)}</AppText>
        {group.lead !== tagliando ? <AppText variant="caption">{`Prima: ${nextDueSummary(due, dues.today)}`}</AppText> : null}
      </Card>

      <Button
        label="Ho fatto il tagliando"
        icon="check"
        onPress={() => router.push({ pathname: '/intervento/nuovo', params: { lavoro: tagliando.id } })}
      />

      {list('Si fa ogni volta', everyTime)}
      {list('Solo quando tocca', whenDue)}

      <Button label="Impostazioni del tagliando" icon="tune" variant="ghost" onPress={() => open(tagliando.id)} />
      {canFix ? (
        <Button
          label="Sistema il tagliando"
          icon="build"
          variant="ghost"
          onPress={() => router.push({ pathname: '/piano/sistema-tagliando', params: { vehicleId: vehicle.id } })}
        />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  flex: { flex: 1 },
});
