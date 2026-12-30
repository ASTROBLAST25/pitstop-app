/**
 * Voci di una categoria dei costi in un anno (SPEC.md §6.2 S11, "Tocca una categoria per
 * vedere le voci"). Si apre dalla scheda Costi con: categoria, anno e veicolo ('tutti' = tutti
 * i veicoli, anche archiviati). Toccando una voce si apre l'intervento, il rifornimento o la
 * scadenza.
 */
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback } from 'react';
import { StyleSheet, View } from 'react-native';

import { LoadError } from '@/components/load-error';
import { AppText, Card, ListRow, Screen } from '@/components/ui';
import { CostBubble } from '@/components/visuals';
import { listCostEntries } from '@/db/costs';
import { useDb } from '@/db/provider';
import {
  categoryEntries,
  costCategoryLabel,
  formatPercent,
  isCostCategory,
  yearCosts,
  type CostEntry,
} from '@/domain/costs';
import { formatDate, formatEuro } from '@/domain/format';
import { useAppState, useCategoryInfo } from '@/state/app-state';
import { useLoad } from '@/state/use-load';
import { SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

function openEntry(entry: CostEntry) {
  const params = { id: entry.id };
  if (entry.source === 'intervento') router.push({ pathname: '/intervento/[id]', params });
  else if (entry.source === 'rifornimento') router.push({ pathname: '/rifornimento/[id]', params });
  else router.push({ pathname: '/scadenza/[id]', params });
}

export default function CostCategoryScreen() {
  const db = useDb();
  const palette = usePalette();
  const { vehicles } = useAppState();
  const categoryOf = useCategoryInfo();
  const params = useLocalSearchParams<{ categoria: string; anno: string; veicolo: string }>();

  const vehicleId = !params.veicolo || params.veicolo === 'tutti' ? null : params.veicolo;
  const category = params.categoria && isCostCategory(params.categoria) ? params.categoria : null;
  const year = Number(params.anno);

  const load = useCallback(() => listCostEntries(db, vehicleId), [db, vehicleId]);
  const { data: entries, failed, retry } = useLoad(load);

  if (!category || !Number.isInteger(year)) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Spese' }} />
        <AppText>Gruppo non trovato.</AppText>
      </Screen>
    );
  }
  const title = `${costCategoryLabel(category, (key) => categoryOf(key).label)} ${year}`;
  if (failed) {
    return (
      <>
        <Stack.Screen options={{ title }} />
        <LoadError what="le spese" onRetry={retry} />
      </>
    );
  }
  if (entries === null) {
    return (
      <View style={{ flex: 1, backgroundColor: palette.background }}>
        <Stack.Screen options={{ title }} />
      </View>
    );
  }

  const list = categoryEntries(entries, year, category);
  const total = yearCosts(entries, year).categories.find((c) => c.category === category);
  const names = new Map(vehicles.map((v) => [v.id, v.name]));
  const scopeLabel = vehicleId ? (names.get(vehicleId) ?? '') : 'tutte le auto';

  return (
    <Screen>
      <Stack.Screen options={{ title }} />
      <Card style={styles.header}>
        <CostBubble category={category} size={48} />
        <View style={styles.headerText}>
          <AppText variant="title">{formatEuro(total?.cents ?? 0)}</AppText>
          <AppText variant="caption">
            {total
              ? `${total.count} ${total.count === 1 ? 'spesa' : 'spese'} · ${formatPercent(total.percentTenths)} del totale del ${year}`
              : `Nessuna spesa nel ${year}`}
          </AppText>
          <AppText variant="caption">{scopeLabel}</AppText>
        </View>
      </Card>

      {list.length > 0 ? (
        <Card style={styles.list}>
          {list.map((entry) => (
            <ListRow
              key={`${entry.source}-${entry.id}`}
              title={entry.label}
              subtitle={[formatDate(entry.date), vehicleId ? null : names.get(entry.vehicleId)].filter(Boolean).join(' · ')}
              right={formatEuro(entry.cents)}
              onPress={() => openEntry(entry)}
            />
          ))}
        </Card>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: SPACING.lg },
  headerText: { flex: 1, gap: 2 },
  list: { paddingVertical: 0 },
});
