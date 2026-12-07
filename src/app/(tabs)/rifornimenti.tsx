/**
 * Scheda Rifornimenti (SPEC.md §6.2, S9; §7.6): in alto i consumi medi degli ultimi 12 mesi per
 * carburante e la spesa; sotto i rifornimenti raggruppati per anno. Ogni voce: data, km, carburante,
 * litri, importo, €/l, pieno o parziale, e il consumo del tratto che finisce lì.
 * Toccando una voce si apre il modulo di modifica (con "Elimina").
 * Veicoli "altro" (metano, elettrico): registro disattivato, restano visibili eventuali vecchie voci.
 */
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, SectionList, StyleSheet, View } from 'react-native';

import { AppText, Card, Icon } from '@/components/ui';
import { FuelBubble } from '@/components/visuals';
import { listFuelEntries } from '@/db/fuel';
import { useDb } from '@/db/provider';
import { today } from '@/domain/clock';
import {
  consumptionSegments,
  formatConsumption,
  formatLiters,
  formatPricePerLiter,
  FUEL_KIND_LABELS,
  fuelLogEnabled,
  fuelSummary,
  groupFuelByYear,
  yearConsumption,
  type ConsumptionSegment,
  type FuelEntry,
  type FuelSummary,
} from '@/domain/fuel';
import { formatDate, formatEuro, formatKm, groupThousands } from '@/domain/format';
import { useAppState } from '@/state/app-state';
import { SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

export default function FuelScreen() {
  const db = useDb();
  const palette = usePalette();
  const { selectedVehicle, dataVersion } = useAppState();
  const [entries, setEntries] = useState<FuelEntry[] | null>(null);

  const vehicleId = selectedVehicle?.id ?? null;
  useFocusEffect(
    useCallback(() => {
      let active = true;
      if (vehicleId) {
        listFuelEntries(db, vehicleId).then((list) => {
          if (active) setEntries(list);
        });
      } else {
        setEntries([]);
      }
      return () => {
        active = false;
      };
      // dataVersion: ricarica dopo ogni modifica ai dati
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [db, vehicleId, dataVersion]),
  );

  if (!selectedVehicle) {
    return (
      <View style={[styles.empty, { backgroundColor: palette.background }]}>
        <AppText>Nessun veicolo attivo: aggiungine uno dalla Home.</AppText>
      </View>
    );
  }
  if (entries === null) return <View style={{ flex: 1, backgroundColor: palette.background }} />;

  const enabled = fuelLogEnabled(selectedVehicle.fuelType);
  const day = today();
  const segments = consumptionSegments(entries);
  const segmentByEnd = new Map<string, ConsumptionSegment>(segments.map((s) => [s.toId, s]));
  const summary = fuelSummary(entries, selectedVehicle.fuelType, day);
  const sections = groupFuelByYear(entries);

  return (
    <View style={{ flex: 1, backgroundColor: palette.background }}>
      <SectionList
        sections={sections}
        keyExtractor={(item) => item.id}
        stickySectionHeadersEnabled={false}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          !enabled ? (
            <Card style={styles.headerCard}>
              <AppText variant="subtitle">Registro non disponibile</AppText>
              <AppText color={palette.textSecondary}>
                {`I rifornimenti e i consumi si registrano per i veicoli a benzina, diesel o GPL. Per usarli con "${selectedVehicle.name}", cambia il carburante dalla scheda del veicolo.`}
              </AppText>
            </Card>
          ) : entries.length > 0 ? (
            <SummaryCard summary={summary} />
          ) : undefined
        }
        renderSectionHeader={({ section }) => (
          <View style={[styles.sectionHeader, { borderBottomColor: palette.border }]}>
            <View style={styles.sectionTop}>
              <AppText variant="subtitle">{section.year}</AppText>
              <AppText variant="caption">
                {`${section.data.length} ${section.data.length === 1 ? 'rifornimento' : 'rifornimenti'} · ${formatEuro(section.totalCents)}`}
              </AppText>
            </View>
            {yearConsumption(segments, section.year).map(({ fuel, consumption }) => (
              <AppText key={fuel} variant="caption">
                {`Media ${FUEL_KIND_LABELS[fuel]}: ${formatConsumption(consumption)}`}
              </AppText>
            ))}
          </View>
        )}
        renderItem={({ item }) => <FuelRow item={item} segment={segmentByEnd.get(item.id) ?? null} />}
        ListEmptyComponent={
          enabled ? (
            <View style={styles.emptyList}>
              <Icon name="local_gas_station" size={48} color={palette.muted} />
              <AppText style={styles.center} color={palette.textSecondary}>
                Nessun rifornimento registrato. Tocca + per aggiungere il primo: dal secondo pieno in poi vedrai i
                consumi in km/l e l/100 km.
              </AppText>
            </View>
          ) : undefined
        }
      />
      {enabled ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Nuovo rifornimento"
          onPress={() => router.push('/rifornimento/nuovo')}
          style={({ pressed }) => [styles.fab, { backgroundColor: palette.primary, opacity: pressed ? 0.85 : 1 }]}>
          <Icon name="add" size={30} color={palette.onPrimary} />
        </Pressable>
      ) : null}
    </View>
  );
}

function SummaryCard({ summary }: { summary: FuelSummary }) {
  const palette = usePalette();
  return (
    <Card style={styles.headerCard}>
      <AppText variant="subtitle">Ultimi 12 mesi</AppText>
      {summary.perFuel.map(({ fuel, consumption, note }) => (
        <View key={fuel} style={styles.summaryFuel}>
          <View style={styles.summaryLine}>
            <FuelBubble fuel={fuel} size={32} />
            <View style={styles.rowText}>
              <AppText variant="label">{FUEL_KIND_LABELS[fuel]}</AppText>
              <AppText color={consumption ? palette.text : palette.textSecondary}>
                {consumption ? formatConsumption(consumption) : 'Consumo: servono due pieni'}
              </AppText>
            </View>
          </View>
          {consumption && note ? <AppText variant="caption">{note}</AppText> : null}
        </View>
      ))}
      <AppText color={palette.textSecondary}>
        {summary.count > 0
          ? `Spesa: ${formatEuro(summary.spentCents)} · ${formatLiters(summary.litersCl)} · ${groupThousands(summary.count)} ${
              summary.count === 1 ? 'rifornimento' : 'rifornimenti'
            }`
          : 'Nessun rifornimento negli ultimi 12 mesi.'}
      </AppText>
    </Card>
  );
}

function FuelRow({ item, segment }: { item: FuelEntry; segment: ConsumptionSegment | null }) {
  const palette = usePalette();
  const title = `${FUEL_KIND_LABELS[item.fuel]} · ${formatLiters(item.litersCl)} · ${item.isFull ? 'pieno' : 'parziale'}`;
  const details = [formatDate(item.date), formatKm(item.km), item.station].filter(Boolean).join(' · ');
  const consumption = segment ? formatConsumption(segment) : null;
  const price = formatPricePerLiter(item.totalCents, item.litersCl);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${details}, ${formatEuro(item.totalCents)}, ${price}${consumption ? `, consumo ${consumption}` : ''}`}
      onPress={() => router.push({ pathname: '/rifornimento/[id]', params: { id: item.id } })}
      android_ripple={{ color: palette.surfaceAlt }}
      style={[styles.row, { borderBottomColor: palette.border }]}>
      <FuelBubble fuel={item.fuel} />
      <View style={styles.rowText}>
        <AppText numberOfLines={1}>{title}</AppText>
        <AppText variant="caption" numberOfLines={1}>
          {details}
        </AppText>
        {consumption ? (
          <AppText variant="caption" color={palette.text} numberOfLines={1}>
            {consumption}
          </AppText>
        ) : item.missedPrevious ? (
          <AppText variant="caption" numberOfLines={1}>
            Dopo un rifornimento saltato
          </AppText>
        ) : null}
      </View>
      <View style={styles.rowRight}>
        <AppText variant="label" color={palette.text}>
          {formatEuro(item.totalCents)}
        </AppText>
        <AppText variant="caption">{price}</AppText>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  list: { padding: SPACING.lg, paddingBottom: 96 },
  headerCard: { gap: SPACING.md, marginBottom: SPACING.sm },
  summaryFuel: { gap: SPACING.xs },
  summaryLine: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  sectionHeader: {
    gap: 2,
    paddingTop: SPACING.lg,
    paddingBottom: SPACING.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  sectionTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    minHeight: 64,
    paddingVertical: SPACING.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowText: { flex: 1, gap: 2 },
  rowRight: { alignItems: 'flex-end', gap: 2 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: SPACING.xl },
  emptyList: { alignItems: 'center', gap: SPACING.md, paddingTop: SPACING.xxl, paddingHorizontal: SPACING.xl },
  center: { textAlign: 'center' },
  fab: {
    position: 'absolute',
    right: SPACING.xl,
    bottom: SPACING.xl,
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 4,
  },
});
