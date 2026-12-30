/**
 * Scheda Rifornimenti (SPEC.md §6.2, S9; §7.6): in alto i consumi medi degli ultimi 12 mesi per
 * carburante e la spesa (sopra, se serve, l'avviso «Consumi più del solito»); sotto le righe «Consumi»
 * (P111) e «Prezzo al litro» (v1.1, P57), che aprono l'andamento dei consumi e quello del prezzo con i
 * distributori più convenienti; poi la casella "Cerca…" (distributore e note), i filtri per anno e
 * per carburante (solo se ce n'è più d'uno) e, con ricerca o filtri, il totale dei risultati con
 * "Togli i filtri"; poi i rifornimenti raggruppati per anno. Ogni voce: data, km, carburante,
 * litri, importo, €/l, pieno o parziale, e il consumo del tratto che finisce lì.
 * Toccando una voce si apre la sua pagina (rifornimento/[id]).
 * Veicoli "altro" (metano, elettrico): registro disattivato, restano visibili eventuali vecchie voci.
 * v1.5 (P72): ogni anno è una tendina; gli anni chiusi mostrano solo il riepilogo e si aprono
 * toccandoli. P117: all'inizio è aperto il più recente con rifornimenti, e quello che si apre o si
 * chiude resta così finché l'app è aperta; si riparte cambiando auto e dopo un rifornimento nuovo.
 * Con una ricerca o un filtro attivi gli anni dei risultati sono tutti aperti.
 * L'elenco torna in cima cambiando auto e dopo un rifornimento nuovo.
 * Mentre si cerca, riquadro e righe sopra la casella si nascondono: con la tastiera aperta si vedono i risultati.
 */
import { router, useFocusEffect, type Href } from 'expo-router';
import { Fragment, useCallback, useEffect, useRef, useState, type ComponentRef, type RefObject } from 'react';
import { Keyboard, Pressable, SectionList, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';

import { ADD_BUTTON_SPACE, AddButton, useAddButton } from '@/components/add-button';
import { ConsumptionWarning } from '@/components/consumption-warning';
import { LoadError } from '@/components/load-error';
import { FilterChips, ResultsBar, SearchBox } from '@/components/list-filters';
import { AppText, Card, Icon, type IconName } from '@/components/ui';
import { FuelBubble } from '@/components/visuals';
import { today } from '@/domain/clock';
import { consumptionTrend } from '@/domain/consumption-trend';
import {
  consumptionNote,
  consumptionSegments,
  formatConsumption,
  formatLiters,
  formatPricePerLiter,
  FUEL_KIND_LABELS,
  FUEL_KINDS,
  fuelLogEnabled,
  fuelSummary,
  groupFuelByYear,
  yearConsumption,
  missingConsumptionReason,
  neededForConsumption,
  newestFuelYear,
  spentSplit,
  type ConsumptionSegment,
  type FuelEntry,
  type FuelSummary,
  type FuelYearSection,
} from '@/domain/fuel';
import { formatDate, formatEuro, formatKm, groupThousands } from '@/domain/format';
import { filterFuel, fuelFiltersActive, NO_FUEL_FILTERS, noteSnippet, type FuelFilters } from '@/domain/search';
import { useAppState } from '@/state/app-state';
import { useFuelEntries } from '@/state/use-fuel-entries';
import { takeFuelListTop } from '@/state/fuel-list-top';
import { RADIUS, SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

/** Da questo ingrandimento delle scritte le righe dell'elenco vanno a capo, con l'importo sotto. */
const LARGE_TEXT = 1.3;

/** Un anno dell'elenco: `data` è vuoto se l'anno è chiuso, `all` li ha sempre tutti. */
type YearSection = FuelYearSection<FuelEntry> & { open: boolean; all: FuelEntry[] };

/** Anni aperti o chiusi a mano; per gli altri vale la scelta di partenza. */
type YearChoices = Readonly<Record<string, boolean>>;

function scrollListToTop(list: RefObject<SectionList<FuelEntry, YearSection> | null>) {
  list.current?.getScrollResponder()?.scrollTo({ y: 0, animated: false });
}

export default function FuelScreen() {
  const palette = usePalette();
  const { selectedVehicle } = useAppState();
  const [filters, setFilters] = useState<FuelFilters>(NO_FUEL_FILTERS);
  const addButton = useAddButton(selectedVehicle?.id ?? null);
  const vehicleId = selectedVehicle?.id ?? null;
  const [yearChoices, setYearChoices] = useState<{ vehicleId: string | null; open: YearChoices }>({ vehicleId, open: {} });
  // Cambiando auto le scelte di prima non valgono più.
  if (yearChoices.vehicleId !== vehicleId) setYearChoices({ vehicleId, open: {} });
  const listRef = useRef<SectionList<FuelEntry, YearSection>>(null);
  useEffect(() => scrollListToTop(listRef), [vehicleId]);
  // La casella «Cerca…» è in uso con la tastiera aperta. Chiudendola con «Indietro» la casella resta
  // attiva: ritoccandola non arriva un altro `onFocus`, solo la tastiera che si riapre.
  const [typing, setTyping] = useState(false);
  const searchRef = useRef<ComponentRef<typeof TextInput>>(null);
  const startTyping = useCallback(() => {
    setTyping(true);
    scrollListToTop(listRef);
  }, []);
  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', () => {
      if (searchRef.current?.isFocused()) startTyping();
    });
    const closed = Keyboard.addListener('keyboardDidHide', () => setTyping(false));
    return () => {
      shown.remove();
      closed.remove();
    };
  }, [startTyping]);
  useFocusEffect(
    useCallback(() => {
      // Dopo un rifornimento nuovo si riparte dalle scelte iniziali: l’anno più recente torna aperto.
      if (takeFuelListTop()) {
        setYearChoices((c) => ({ ...c, open: {} }));
        scrollListToTop(listRef);
      }
    }, []),
  );
  const { entries, failed, retry } = useFuelEntries(vehicleId);

  if (!selectedVehicle) {
    return (
      <View style={[styles.empty, { backgroundColor: palette.background }]}>
        <AppText>Nessuna auto attiva: aggiungine una dalla Home.</AppText>
      </View>
    );
  }
  if (failed) return <LoadError what="i rifornimenti" onRetry={retry} />;
  if (entries === null) return <View style={{ flex: 1, backgroundColor: palette.background }} />;

  const enabled = fuelLogEnabled(selectedVehicle.fuelType);
  const day = today();
  const segments = consumptionSegments(entries);
  const segmentByEnd = new Map<string, ConsumptionSegment>(segments.map((s) => [s.toId, s]));
  const summary = fuelSummary(entries, selectedVehicle.fuelType, day);
  const trend = consumptionTrend(entries, selectedVehicle.fuelType, day);
  const years = [...new Set(entries.map((e) => e.date.slice(0, 4)))];
  const fuels = FUEL_KINDS.filter((k) => entries.some((e) => e.fuel === k));
  // Un filtro che non corrisponde più a nessun rifornimento (cambio veicolo, eliminazione) non vale più.
  const active: FuelFilters = {
    ...filters,
    year: filters.year !== null && years.includes(filters.year) ? filters.year : null,
    fuel: filters.fuel !== null && fuels.includes(filters.fuel) ? filters.fuel : null,
  };
  const filtered = filterFuel(entries, active);
  const filtering = fuelFiltersActive(active);
  const searching = typing || active.query.trim() !== '';
  // Le medie degli anni restano calcolate su tutti i rifornimenti: filtrare non cambia i consumi.
  const newest = newestFuelYear(entries);
  const isOpen = (year: string) => yearChoices.open[year] ?? year === newest;
  const sections = groupFuelByYear(filtered).map((section) => {
    const open = filtering || isOpen(section.year);
    return { ...section, open, all: section.data, data: open ? section.data : [] };
  });
  // La nota sopra serve solo se una media si vede, nel riquadro o in un anno dei risultati.
  const hasAverages =
    (!searching && summary.perFuel.some((f) => f.consumption)) || sections.some((s) => yearConsumption(segments, s.year).length > 0);
  const toggleYear = (year: string) =>
    setYearChoices((c) => ({ ...c, open: { ...c.open, [year]: !isOpen(year) } }));
  const set = (change: Partial<FuelFilters>) => setFilters((f) => ({ ...f, ...change }));
  // Scelto un filtro si guardano i risultati: la tastiera della ricerca li coprirebbe.
  const pick = (change: Partial<FuelFilters>) => {
    Keyboard.dismiss();
    set(change);
  };
  const resultsText = () => {
    const spent = filtered.reduce((sum, e) => sum + e.totalCents, 0);
    const liters = filtered.reduce((sum, e) => sum + e.litersCl, 0);
    const total = `${filtered.length} ${filtered.length === 1 ? 'rifornimento' : 'rifornimenti'} · ${formatEuro(spent)} · ${formatLiters(liters)}`;
    const split = spentSplit(filtered);
    return split ? `${total}\n${split}` : total;
  };

  return (
    <View style={{ flex: 1, backgroundColor: palette.background }}>
      <SectionList
        {...addButton.listProps}
        ref={listRef}
        // Con la tastiera della ricerca aperta vale già il primo tocco.
        keyboardShouldPersistTaps="handled"
        sections={sections}
        keyExtractor={(item) => item.id}
        stickySectionHeadersEnabled={false}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          !enabled ? (
            <Card style={styles.headerCard}>
              <AppText variant="subtitle">Registro non disponibile</AppText>
              <AppText color={palette.textSecondary}>
                {`I rifornimenti e i consumi si registrano per le auto a benzina, diesel o GPL. Per usarli con «${selectedVehicle.name}», cambia l'alimentazione in «Modifica auto».`}
              </AppText>
            </Card>
          ) : entries.length > 0 ? (
            <View style={styles.filters}>
              {searching ? null : (
                <>
                  {trend?.high ? <ConsumptionWarning trend={trend} /> : null}
                  <SummaryCard summary={summary} />
                  <PageLink icon="water_drop" title="Consumi" caption="Andamento nel tempo" href="/rifornimento/consumi" />
                  <PageLink
                    icon="show_chart"
                    title="Prezzo al litro"
                    caption="Andamento e distributori più convenienti"
                    href="/rifornimento/prezzo"
                  />
                </>
              )}
              <SearchBox
                value={filters.query}
                onChange={(query) => set({ query })}
                onFocus={startTyping}
                onBlur={() => setTyping(false)}
                inputRef={searchRef}
                placeholder="Cerca: distributore, note…"
              />
              <FilterChips
                label="Anno"
                options={years.map((y) => ({ value: y, label: y }))}
                value={active.year}
                onChange={(year) => pick({ year })}
                allLabel="Tutti gli anni"
              />
              <FilterChips
                label="Carburante"
                options={fuels.map((k) => ({ value: k, label: FUEL_KIND_LABELS[k] }))}
                value={active.fuel}
                onChange={(fuel) => pick({ fuel: fuel as FuelFilters['fuel'] })}
                allLabel="Tutti i carburanti"
              />
              {filtering ? <ResultsBar text={resultsText()} onClear={() => pick(NO_FUEL_FILTERS)} /> : null}
              {filtering && hasAverages ? <AppText variant="caption">Le medie contano tutti i rifornimenti.</AppText> : null}
            </View>
          ) : undefined
        }
        renderSectionHeader={({ section }) => {
          const count = `${section.all.length} ${section.all.length === 1 ? 'rifornimento' : 'rifornimenti'}`;
          const averages = yearConsumption(segments, section.year);
          const averageText = (a: (typeof averages)[number]) =>
            `Media ${a.fuel === 'gpl' ? 'GPL' : FUEL_KIND_LABELS[a.fuel].toLowerCase()}: ${formatConsumption(a.consumption)}`;
          const gplNote = consumptionNote(selectedVehicle.fuelType, entries, segments.filter((s) => s.fuel === 'gpl'));
          const split = spentSplit(section.all);
          return (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: section.open, disabled: filtering }}
              accessibilityLabel={`${section.year}, ${count}, ${formatEuro(section.totalCents)}${split ? `, ${split}` : ''}${averages
                .map((a) => `, ${averageText(a)}${a.fuel === 'gpl' && gplNote ? `, ${gplNote}` : ''}`)
                .join('')}`}
              accessibilityHint={filtering ? undefined : section.open ? 'Tocca per chiudere' : 'Tocca per aprire'}
              disabled={filtering}
              onPress={() => toggleYear(section.year)}
              android_ripple={{ color: palette.surfaceAlt }}
              style={[styles.sectionHeader, { borderBottomColor: palette.border }]}>
              <View style={styles.sectionTop}>
                <View style={styles.sectionYear}>
                  {filtering ? null : (
                    <Icon name={section.open ? 'expand_less' : 'expand_more'} color={palette.textSecondary} />
                  )}
                  <AppText variant="subtitle">{section.year}</AppText>
                </View>
                <AppText variant="caption">{`${count} · ${formatEuro(section.totalCents)}`}</AppText>
              </View>
              {split ? <AppText variant="caption">{split}</AppText> : null}
              {averages.map((average) => (
                <Fragment key={average.fuel}>
                  <AppText variant="caption">{averageText(average)}</AppText>
                  {average.fuel === 'gpl' ? <AppText variant="caption">{gplNote}</AppText> : null}
                </Fragment>
              ))}
            </Pressable>
          );
        }}
        renderItem={({ item }) => (
          <FuelRow
            note={noteSnippet(active.query, item.notes, [item.station])}
            item={item}
            segment={segmentByEnd.get(item.id) ?? null}
            noConsumption={segmentByEnd.has(item.id) ? null : missingConsumptionReason(entries, item.id)}
          />
        )}
        ListEmptyComponent={
          entries.length > 0 ? (
            <View style={styles.emptyList}>
              <Icon name="local_gas_station" size={48} color={palette.muted} />
              <AppText style={styles.center} color={palette.textSecondary}>
                Nessun rifornimento trovato con questa ricerca o questi filtri.
              </AppText>
            </View>
          ) : enabled ? (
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
        <AddButton label="Nuovo rifornimento" href="/rifornimento/nuovo" hidden={addButton.hidden} />
      ) : null}
    </View>
  );
}

function SummaryCard({ summary }: { summary: FuelSummary }) {
  const palette = usePalette();
  const withGpl = summary.perFuel.some((f) => f.fuel === 'gpl');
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
                {consumption ? formatConsumption(consumption) : `Consumo: ${neededForConsumption(fuel, withGpl)}`}
              </AppText>
            </View>
          </View>
          {consumption && note ? <AppText variant="caption">{note}</AppText> : null}
        </View>
      ))}
      <View style={styles.summarySpent}>
        <AppText color={palette.textSecondary}>
          {summary.count > 0
            ? `Spesa: ${formatEuro(summary.spentCents)} · ${formatLiters(summary.litersCl)} · ${groupThousands(summary.count)} ${
                summary.count === 1 ? 'rifornimento' : 'rifornimenti'
              }`
            : 'Nessun rifornimento negli ultimi 12 mesi.'}
        </AppText>
        {summary.spentSplit ? <AppText color={palette.textSecondary}>{summary.spentSplit}</AppText> : null}
      </View>
    </Card>
  );
}

/** Una riga che apre una pagina: «Consumi» (P111) e «Prezzo al litro» (v1.1, P57). */
function PageLink({ icon, title, caption, href }: { icon: IconName; title: string; caption: string; href: Href }) {
  const palette = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}: ${caption.toLowerCase()}`}
      onPress={() => router.push(href)}
      android_ripple={{ color: palette.surfaceAlt }}
      style={[styles.pageLink, { backgroundColor: palette.surface, borderColor: palette.border }]}>
      <Icon name={icon} color={palette.primary} />
      <View style={styles.rowText}>
        <AppText variant="label">{title}</AppText>
        <AppText variant="caption">{caption}</AppText>
      </View>
      <Icon name="chevron_right" color={palette.muted} />
    </Pressable>
  );
}

function FuelRow({
  item,
  segment,
  noConsumption,
  note,
}: {
  item: FuelEntry;
  segment: ConsumptionSegment | null;
  noConsumption: string | null;
  note: string | null;
}) {
  const palette = usePalette();
  const large = useWindowDimensions().fontScale > LARGE_TEXT;
  const lines = large ? undefined : 1;
  const title = `${FUEL_KIND_LABELS[item.fuel]} · ${formatLiters(item.litersCl)} · ${item.isFull ? 'pieno' : 'parziale'}`;
  const details = [formatDate(item.date), formatKm(item.km), item.station].filter(Boolean).join(' · ');
  const consumption = segment ? formatConsumption(segment) : null;
  const price = formatPricePerLiter(item.totalCents, item.litersCl);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${details}, ${formatEuro(item.totalCents)}, ${price}${consumption ? `, consumo ${consumption}` : noConsumption ? `, ${noConsumption}` : ''}${note ? `. Nota: ${note}` : ''}`}
      onPress={() => router.push({ pathname: '/rifornimento/[id]', params: { id: item.id } })}
      android_ripple={{ color: palette.surfaceAlt }}
      style={[styles.row, { borderBottomColor: palette.border }]}>
      <FuelBubble fuel={item.fuel} />
      <View style={styles.rowText}>
        <AppText numberOfLines={lines}>{title}</AppText>
        <AppText variant="caption" numberOfLines={lines}>
          {details}
        </AppText>
        {consumption ? (
          <AppText variant="caption" color={palette.text} numberOfLines={lines}>
            {consumption}
          </AppText>
        ) : noConsumption ? (
          <AppText variant="caption" numberOfLines={lines}>
            {noConsumption}
          </AppText>
        ) : null}
        {note ? (
          <AppText variant="caption" color={palette.primary} numberOfLines={2}>
            {`Nota: ${note}`}
          </AppText>
        ) : null}
        {large ? (
          <AppText variant="label" color={palette.text}>
            {`${formatEuro(item.totalCents)} · ${price}`}
          </AppText>
        ) : null}
      </View>
      {large ? null : (
        <View style={styles.rowRight}>
          <AppText variant="label" color={palette.text}>
            {formatEuro(item.totalCents)}
          </AppText>
          <AppText variant="caption">{price}</AppText>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  list: { padding: SPACING.lg, paddingBottom: ADD_BUTTON_SPACE },
  headerCard: { gap: SPACING.md, marginBottom: SPACING.sm },
  pageLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    minHeight: 56,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm,
    borderRadius: RADIUS.md,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: SPACING.sm,
    overflow: 'hidden',
  },
  filters: { gap: SPACING.sm, marginBottom: SPACING.sm },
  summaryFuel: { gap: SPACING.xs },
  summarySpent: { gap: SPACING.xs },
  summaryLine: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  sectionHeader: {
    gap: 2,
    minHeight: 48,
    paddingTop: SPACING.lg,
    paddingBottom: SPACING.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  sectionTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: SPACING.sm },
  sectionYear: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs },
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
});
