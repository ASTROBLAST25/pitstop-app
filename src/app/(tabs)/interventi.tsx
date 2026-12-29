/**
 * Scheda Interventi (SPEC.md §6.2, S2): interventi del veicolo selezionato, raggruppati per anno.
 * In alto (v1.1) la casella "Cerca…" (descrizione, officina, note e categoria), poi i filtri per
 * anno o periodo e per categoria; con ricerca o filtri, il numero dei risultati, la loro spesa e
 * "Togli i filtri". I filtri si perdono chiudendo l'app (scelta dell'utente).
 * Ogni voce: data, icona della categoria, descrizione, km, costo e graffetta se ci sono foto.
 */
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Keyboard, Pressable, SectionList, StyleSheet, View } from 'react-native';

import { ADD_BUTTON_SPACE, AddButton, useAddButton } from '@/components/add-button';
import { FilterChips, PeriodDialog, ResultsBar, SearchBox } from '@/components/list-filters';
import { AppText, Icon } from '@/components/ui';
import { CategoryBubble } from '@/components/visuals';
import { useDb } from '@/db/provider';
import { listServiceRecords, type ServiceListItem } from '@/db/services';
import { formatDate, formatEuro, formatKm } from '@/domain/format';
import {
  filterServices,
  jobsFound,
  NO_SERVICE_FILTERS,
  noteSnippet,
  periodLabel,
  serviceFilterCategory,
  serviceFiltersActive,
  type ServiceFilters,
} from '@/domain/search';
import { groupByYear } from '@/domain/service';
import { useAppState, useCategoryInfo } from '@/state/app-state';
import { SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

export default function InterventionsScreen() {
  const db = useDb();
  const palette = usePalette();
  const { selectedVehicle, dataVersion } = useAppState();
  const categoryOf = useCategoryInfo();
  const [records, setRecords] = useState<ServiceListItem[] | null>(null);
  const [filters, setFilters] = useState<ServiceFilters>(NO_SERVICE_FILTERS);
  const [periodOpen, setPeriodOpen] = useState(false);
  const addButton = useAddButton(selectedVehicle?.id ?? null);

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
        <AppText>Nessuna auto attiva: aggiungine una dalla Home.</AppText>
      </View>
    );
  }
  if (records === null) return <View style={{ flex: 1, backgroundColor: palette.background }} />;

  const years = [...new Set(records.map((r) => r.date.slice(0, 4)))];
  const categories: string[] = [...new Set(records.map((r) => serviceFilterCategory(r.category)))];
  // Un filtro che non corrisponde più a nessun intervento (cambio veicolo, eliminazione) non vale più.
  const active: ServiceFilters = {
    ...filters,
    year: filters.year !== null && years.includes(filters.year) ? filters.year : null,
    category: filters.category !== null && categories.includes(filters.category) ? filters.category : null,
  };
  const filtered = filterServices(records, active, (key) => categoryOf(key).label);
  const sections = groupByYear(filtered);
  const filtering = serviceFiltersActive(active);
  const set = (change: Partial<ServiceFilters>) => setFilters((f) => ({ ...f, ...change }));
  // Scelto un filtro si guardano i risultati: la tastiera della ricerca li coprirebbe.
  const pick = (change: Partial<ServiceFilters>) => {
    Keyboard.dismiss();
    set(change);
  };

  return (
    <View style={{ flex: 1, backgroundColor: palette.background }}>
      <SectionList
        {...addButton.listProps}
        // Con la tastiera della ricerca aperta vale già il primo tocco.
        keyboardShouldPersistTaps="handled"
        sections={sections}
        keyExtractor={(item) => item.id}
        stickySectionHeadersEnabled={false}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          records.length > 0 ? (
            <View style={styles.filters}>
              <SearchBox
                value={filters.query}
                onChange={(query) => set({ query })}
                placeholder="Cerca: officina, pastiglie, gomme…"
              />
              <FilterChips
                label="Anno o periodo"
                options={years.map((y) => ({ value: y, label: y }))}
                value={active.year}
                onChange={(year) => pick({ year, period: null })}
                allLabel="Tutti gli anni"
                extra={{
                  label: active.period ? periodLabel(active.period) : 'Periodo…',
                  selected: active.period !== null,
                  onPress: () => {
                    Keyboard.dismiss();
                    setPeriodOpen(true);
                  },
                }}
              />
              <FilterChips
                label="Gruppo"
                options={categories.map((c) => ({ value: c, label: categoryOf(c).label }))}
                value={active.category}
                onChange={(category) => pick({ category })}
                allLabel="Tutti"
              />
              {filtering ? (
                <ResultsBar
                  text={countAndCost(filtered)}
                  onClear={() => pick(NO_SERVICE_FILTERS)}
                />
              ) : null}
            </View>
          ) : undefined
        }
        renderSectionHeader={({ section }) => (
          <View style={[styles.sectionHeader, { borderBottomColor: palette.border }]}>
            <AppText variant="subtitle">{section.year}</AppText>
            <AppText variant="caption">
              {countAndCost(section.data)}
            </AppText>
          </View>
        )}
        renderItem={({ item }) => {
          const found = jobsFound(active.query, item.title, item.jobNames);
          const note = noteSnippet(active.query, item.notes, [item.title, item.workshop, ...found]);
          return <ServiceRow item={item} found={found} note={note} />;
        }}
        ListEmptyComponent={
          <View style={styles.emptyList}>
            <Icon name="build" size={48} color={palette.muted} />
            <AppText style={styles.center} color={palette.textSecondary}>
              {records.length === 0
                ? 'Nessun intervento registrato. Tocca + per aggiungere il primo: tagliando, gomme, riparazioni…'
                : 'Nessun intervento trovato con questa ricerca o questi filtri.'}
            </AppText>
          </View>
        }
      />
      <AddButton label="Nuovo intervento" href="/intervento/nuovo" hidden={addButton.hidden} />
      <PeriodDialog
        visible={periodOpen}
        initial={active.period}
        onApply={(period) => set({ period, year: null })}
        onClose={() => setPeriodOpen(false)}
      />
    </View>
  );
}

/** "3 interventi · 450,00 €"; senza il totale se nessuno ha il costo (non "0,00 €"). */
function countAndCost(list: readonly ServiceListItem[]): string {
  const count = `${list.length} ${list.length === 1 ? 'intervento' : 'interventi'}`;
  if (!list.some((r) => r.costCents !== null)) return count;
  return `${count} · ${formatEuro(list.reduce((sum, r) => sum + (r.costCents ?? 0), 0))}`;
}

function ServiceRow({ item, found, note }: { item: ServiceListItem; found: string[]; note: string | null }) {
  const palette = usePalette();
  const details = [formatDate(item.date), formatKm(item.km), item.workshop].filter(Boolean).join(' · ');
  // Trovato per un lavoro spuntato (v1.1): si dice quale, perché il titolo non lo mostra.
  const foundText = found.length > 0 ? `Comprende: ${found.join(', ')}` : null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${item.title}, ${details}${item.costCents !== null ? `, ${formatEuro(item.costCents)}` : ''}${
        item.photoCount > 0 ? `, ${item.photoCount} foto` : ''
      }${item.documentCount > 0 ? `, ${item.documentCount} file` : ''}${foundText ? `. ${foundText}` : ''}${note ? `. Nota: ${note}` : ''}`}
      onPress={() => router.push({ pathname: '/intervento/[id]', params: { id: item.id } })}
      android_ripple={{ color: palette.surfaceAlt }}
      style={[styles.row, { borderBottomColor: palette.border }]}>
      <CategoryBubble category={item.category} icon={item.icon} />
      <View style={styles.rowText}>
        <AppText numberOfLines={2}>{item.title}</AppText>
        <AppText variant="caption" numberOfLines={1}>
          {`${formatDate(item.date)} · ${formatKm(item.km)}`}
        </AppText>
        {/* L'officina su una riga sua: accanto a data e km era quasi sempre tagliata (22/12/2026). */}
        {item.workshop ? (
          <AppText variant="caption" numberOfLines={2}>
            {item.workshop}
          </AppText>
        ) : null}
        {foundText ? (
          <AppText variant="caption" color={palette.primary} numberOfLines={2}>
            {foundText}
          </AppText>
        ) : null}
        {note ? (
          <AppText variant="caption" color={palette.primary} numberOfLines={2}>
            {`Nota: ${note}`}
          </AppText>
        ) : null}
      </View>
      <View style={styles.rowRight}>
        {item.costCents !== null ? <AppText variant="label" color={palette.text}>{formatEuro(item.costCents)}</AppText> : null}
        {item.photoCount + item.documentCount > 0 ? (
          <View style={styles.clip}>
            <Icon name="attach_file" size={16} color={palette.textSecondary} />
            <AppText variant="caption">{item.photoCount + item.documentCount}</AppText>
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  list: { padding: SPACING.lg, paddingBottom: ADD_BUTTON_SPACE },
  filters: { gap: SPACING.sm, marginBottom: SPACING.sm },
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
  rowText: { flex: 1, gap: 2 },
  rowRight: { alignItems: 'flex-end', gap: 2 },
  clip: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: SPACING.xl },
  emptyList: { alignItems: 'center', gap: SPACING.md, paddingTop: SPACING.xxl, paddingHorizontal: SPACING.xl },
  center: { textAlign: 'center' },
});
