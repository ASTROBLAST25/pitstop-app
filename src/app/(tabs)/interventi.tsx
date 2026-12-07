/**
 * Scheda Interventi (SPEC.md §6.2, S2): interventi del veicolo selezionato, raggruppati per anno,
 * con filtro per anno e per categoria. Ogni voce: data, icona della categoria, descrizione, km,
 * costo e graffetta se ci sono foto.
 */
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, SectionList, StyleSheet, View } from 'react-native';

import { AppText, Icon } from '@/components/ui';
import { useDb } from '@/db/provider';
import { listServiceRecords, type ServiceListItem } from '@/db/services';
import { formatDate, formatEuro, formatKm } from '@/domain/format';
import { categoryIcon, categoryLabel, groupByYear } from '@/domain/service';
import { useAppState } from '@/state/app-state';
import { RADIUS, SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

export default function InterventionsScreen() {
  const db = useDb();
  const palette = usePalette();
  const { selectedVehicle, dataVersion } = useAppState();
  const [records, setRecords] = useState<ServiceListItem[] | null>(null);
  const [year, setYear] = useState<string | null>(null);
  const [category, setCategory] = useState<string | null>(null);

  const vehicleId = selectedVehicle?.id ?? null;
  useFocusEffect(
    useCallback(() => {
      let active = true;
      if (vehicleId) {
        listServiceRecords(db, vehicleId).then((list) => {
          if (active) setRecords(list);
        });
      } else {
        setRecords([]);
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
  if (records === null) return <View style={{ flex: 1, backgroundColor: palette.background }} />;

  const years = [...new Set(records.map((r) => r.date.slice(0, 4)))];
  const categories: string[] = [...new Set(records.map((r) => r.category))];
  // Un filtro che non corrisponde più a nessun intervento (cambio veicolo, eliminazione) non vale più.
  const activeYear = year !== null && years.includes(year) ? year : null;
  const activeCategory = category !== null && categories.includes(category) ? category : null;
  const filtered = records.filter(
    (r) =>
      (activeYear === null || r.date.startsWith(activeYear)) && (activeCategory === null || r.category === activeCategory),
  );
  const sections = groupByYear(filtered);

  return (
    <View style={{ flex: 1, backgroundColor: palette.background }}>
      <SectionList
        sections={sections}
        keyExtractor={(item) => item.id}
        stickySectionHeadersEnabled={false}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          records.length > 0 ? (
            <View style={styles.filters}>
              <FilterRow
                label="Anno"
                options={years.map((y) => ({ value: y, label: y }))}
                value={activeYear}
                onChange={setYear}
                allLabel="Tutti gli anni"
              />
              <FilterRow
                label="Categoria"
                options={categories.map((c) => ({ value: c, label: categoryLabel(c) }))}
                value={activeCategory}
                onChange={setCategory}
                allLabel="Tutte"
              />
            </View>
          ) : undefined
        }
        renderSectionHeader={({ section }) => (
          <View style={[styles.sectionHeader, { borderBottomColor: palette.border }]}>
            <AppText variant="subtitle">{section.year}</AppText>
            <AppText variant="caption">
              {`${section.data.length} ${section.data.length === 1 ? 'intervento' : 'interventi'} · ${formatEuro(section.totalCents)}`}
            </AppText>
          </View>
        )}
        renderItem={({ item }) => <ServiceRow item={item} />}
        ListEmptyComponent={
          <View style={styles.emptyList}>
            <Icon name="build" size={48} color={palette.muted} />
            <AppText style={styles.center} color={palette.textSecondary}>
              {records.length === 0
                ? 'Nessun intervento registrato. Tocca + per aggiungere il primo: tagliando, gomme, riparazioni…'
                : 'Nessun intervento con questi filtri.'}
            </AppText>
          </View>
        }
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Nuovo intervento"
        onPress={() => router.push('/intervento/nuovo')}
        style={({ pressed }) => [styles.fab, { backgroundColor: palette.primary, opacity: pressed ? 0.85 : 1 }]}>
        <Icon name="add" size={30} color={palette.onPrimary} />
      </Pressable>
    </View>
  );
}

function ServiceRow({ item }: { item: ServiceListItem }) {
  const palette = usePalette();
  const details = [formatDate(item.date), formatKm(item.km), item.workshop].filter(Boolean).join(' · ');
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${item.title}, ${details}${item.costCents !== null ? `, ${formatEuro(item.costCents)}` : ''}${
        item.photoCount > 0 ? `, ${item.photoCount} foto` : ''
      }`}
      onPress={() => router.push({ pathname: '/intervento/[id]', params: { id: item.id } })}
      android_ripple={{ color: palette.surfaceAlt }}
      style={[styles.row, { borderBottomColor: palette.border }]}>
      <View style={[styles.rowIcon, { backgroundColor: palette.surfaceAlt }]}>
        <Icon name={categoryIcon(item.category)} color={palette.primary} />
      </View>
      <View style={styles.rowText}>
        <AppText numberOfLines={1}>{item.title}</AppText>
        <AppText variant="caption" numberOfLines={1}>
          {details}
        </AppText>
      </View>
      <View style={styles.rowRight}>
        {item.costCents !== null ? <AppText variant="label" color={palette.text}>{formatEuro(item.costCents)}</AppText> : null}
        {item.photoCount > 0 ? (
          <View style={styles.clip}>
            <Icon name="attach_file" size={16} color={palette.textSecondary} />
            <AppText variant="caption">{item.photoCount}</AppText>
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

function FilterRow({
  label,
  options,
  value,
  onChange,
  allLabel,
}: {
  label: string;
  options: { value: string; label: string }[];
  value: string | null;
  onChange: (value: string | null) => void;
  allLabel: string;
}) {
  const palette = usePalette();
  if (options.length < 2) return null;
  const all = [{ value: null as string | null, label: allLabel }, ...options];
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} accessibilityLabel={label}>
      {all.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value ?? 'tutti'}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            onPress={() => onChange(option.value)}
            style={[
              styles.chip,
              {
                backgroundColor: selected ? palette.primary : palette.surface,
                borderColor: selected ? palette.primary : palette.border,
              },
            ]}>
            <AppText variant="caption" color={selected ? palette.onPrimary : palette.text}>
              {option.label}
            </AppText>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  list: { padding: SPACING.lg, paddingBottom: 96 },
  filters: { gap: SPACING.sm, marginBottom: SPACING.sm },
  chips: { gap: SPACING.sm },
  chip: {
    borderWidth: 1,
    borderRadius: RADIUS.pill,
    paddingHorizontal: SPACING.md,
    minHeight: 36,
    justifyContent: 'center',
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    paddingTop: SPACING.lg,
    paddingBottom: SPACING.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    minHeight: 64,
    paddingVertical: SPACING.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  rowText: { flex: 1, gap: 2 },
  rowRight: { alignItems: 'flex-end', gap: 2 },
  clip: { flexDirection: 'row', alignItems: 'center', gap: 2 },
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
