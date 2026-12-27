/**
 * Scheda Costi (SPEC.md §6.2 S11, §7.7): anno (‹ 2026 ›), "questo veicolo / tutti i veicoli",
 * totale dell'anno, spese per categoria e totali degli ultimi 5 anni.
 *
 * - Grafico per categoria: barre orizzontali di un solo colore, dalla categoria più cara;
 *   ogni riga ha anche importo e percentuale, ed è anche l'elenco delle categorie.
 *   Toccando una riga si vedono le voci (schermata spese/[categoria]).
 * - Ultimi 5 anni: colonne che finiscono con l'anno in corso (v1.5; prima con l'anno scelto),
 *   così restano ferme; quello scelto è in blu. Toccando una colonna si passa a quell'anno.
 *   Un anno più vecchio, scelto con le frecce, fa finire il grafico con quell'anno.
 * - Barre e colonne sono semplici View, senza librerie grafiche (SPEC.md §3.2).
 * - Confronto con l'anno prima (v1.6, P79) sotto il totale e su ogni gruppo; pulsante «Il tuo
 *   <anno>» che apre il riepilogo dell'anno (schermata anno), per l'auto o per tutti i veicoli.
 * - «Spesa prevista» (P91) sotto il totale, solo con l'anno in corso: i prossimi 12 mesi, per l'auto
 *   o per tutte quelle non archiviate. Toccandola si apre l'elenco (schermata spesa-prevista).
 */
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AppText, Button, Card, ChoiceField, Icon, Screen, type IconName } from '@/components/ui';
import { TourTarget } from '@/components/tour-target';
import { CostBubble } from '@/components/visuals';
import { listCostEntries } from '@/db/costs';
import { useDb } from '@/db/provider';
import { today } from '@/domain/clock';
import {
  chartLastYear,
  clampYear,
  compareWithPreviousYear,
  costCategoryLabel,
  costYearRange,
  formatComparison,
  formatComparisonBase,
  formatEuroRounded,
  formatPercent,
  yearCosts,
  yearTotals,
  type CategoryTotal,
  type CostEntry,
  type YearComparison,
} from '@/domain/costs';
import { buildForecast, missingText, NO_PRICES } from '@/domain/forecast';
import { formatEuro } from '@/domain/format';
import { useAppState, useCategoryInfo } from '@/state/app-state';
import { useForecast } from '@/state/use-forecast';
import { SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

type Scope = 'veicolo' | 'tutti';

/** Altezza massima delle colonne degli ultimi 5 anni. */
const CHART_HEIGHT = 120;

export default function CostsScreen() {
  const db = useDb();
  const palette = usePalette();
  const { vehicles, selectedVehicle, dataVersion } = useAppState();
  const [scope, setScope] = useState<Scope>('veicolo');
  const [chosenYear, setChosenYear] = useState<number | null>(null);
  const [entries, setEntries] = useState<CostEntry[] | null>(null);

  // Senza un veicolo attivo (tutti archiviati) si vedono comunque le spese di tutti.
  const showAll = scope === 'tutti' || !selectedVehicle;
  const vehicleId = showAll ? null : selectedVehicle.id;

  useFocusEffect(
    useCallback(() => {
      let active = true;
      listCostEntries(db, vehicleId).then((list) => {
        if (active) setEntries(list);
      });
      return () => {
        active = false;
      };
      // dataVersion: ricarica dopo ogni modifica ai dati
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [db, vehicleId, dataVersion]),
  );

  if (vehicles.length === 0) {
    return (
      <View style={[styles.empty, { backgroundColor: palette.background }]}>
        <AppText>Nessuna auto: aggiungine una dalla Home.</AppText>
      </View>
    );
  }
  if (entries === null) return <View style={{ flex: 1, backgroundColor: palette.background }} />;

  const todayIso = today();
  const currentYear = Number(todayIso.slice(0, 4));
  const range = costYearRange(entries, currentYear);
  const year = clampYear(chosenYear ?? currentYear, range);
  const summary = yearCosts(entries, year);
  const compared = compareWithPreviousYear(entries, year, todayIso);
  const totals = yearTotals(entries, chartLastYear(year, range));
  const maxCategory = summary.categories[0]?.cents ?? 0;

  return (
    <Screen>
      <Card style={styles.gap}>
        <View style={styles.yearRow}>
          <ArrowButton
            icon="chevron_left"
            label="Anno precedente"
            disabled={year <= range.first}
            onPress={() => setChosenYear(year - 1)}
          />
          <AppText variant="title">{String(year)}</AppText>
          <ArrowButton
            icon="chevron_right"
            label="Anno successivo"
            disabled={year >= range.last}
            onPress={() => setChosenYear(year + 1)}
          />
        </View>
        {selectedVehicle && vehicles.length > 1 ? (
          <ChoiceField<Scope>
            label="Spese di"
            options={[
              { value: 'veicolo', label: selectedVehicle.name },
              { value: 'tutti', label: 'Tutte le auto' },
            ]}
            value={scope}
            onChange={setScope}
            hint={scope === 'tutti' ? 'Comprende anche le auto archiviate.' : undefined}
          />
        ) : null}
        <TourTarget name="totale">
          <View style={styles.total}>
            {/* Anno e auto sono già scritti sopra: qui non si ripetono (22/12/2026). */}
            <AppText variant="caption">{selectedVehicle ? 'Totale' : 'Totale di tutte le auto'}</AppText>
            <AppText variant="big">{formatEuro(summary.totalCents)}</AppText>
            {summary.count > 0 ? (
              <AppText variant="caption">{`${summary.count} ${summary.count === 1 ? 'spesa' : 'spese'}`}</AppText>
            ) : null}
            {compared.total ? <ComparisonText comparison={compared.total} withBase /> : null}
          </View>
        </TourTarget>
        <Button
          label={`Il tuo ${year}`}
          icon="star"
          variant="secondary"
          onPress={() =>
            router.push({ pathname: '/anno', params: { anno: String(year), veicolo: vehicleId ?? 'tutti' } })
          }
        />
      </Card>

      {year === currentYear && selectedVehicle ? <ForecastCard vehicleId={vehicleId} /> : null}

      <Card style={styles.gap}>
        <AppText variant="subtitle">Per gruppo</AppText>
        {summary.categories.length === 0 ? (
          <AppText color={palette.textSecondary}>{`Nessuna spesa registrata nel ${year}.`}</AppText>
        ) : (
          summary.categories.map((total) => (
            <CategoryRow
              key={total.category}
              total={total}
              comparison={compared.byCategory.get(total.category) ?? null}
              maxCents={maxCategory}
              onPress={() =>
                router.push({
                  pathname: '/spese/[categoria]',
                  params: { categoria: total.category, anno: String(year), veicolo: vehicleId ?? 'tutti' },
                })
              }
            />
          ))
        )}
      </Card>

      <Card style={styles.gap}>
        <AppText variant="subtitle">Ultimi 5 anni</AppText>
        <YearsChart totals={totals} selected={year} range={range} onSelect={setChosenYear} />
      </Card>

      <AppText variant="caption">
        Contano gli interventi con il costo indicato, i rifornimenti e le scadenze pagate con l&apos;importo, alla data
        del pagamento.
      </AppText>
    </Screen>
  );
}

/** «Spesa prevista» dei prossimi 12 mesi (P91). vehicleId null = tutte le auto non archiviate. */
function ForecastCard({ vehicleId }: { vehicleId: string | null }) {
  const palette = usePalette();
  const { vehicles } = useAppState();
  const ids = vehicleId !== null ? [vehicleId] : vehicles.filter((v) => !v.archived).map((v) => v.id);
  const { data } = useForecast(ids);
  if (!data) return null;
  const { totalCents, monthlyCents, unknownCount } = buildForecast(data.vehicles, 'mesi12', data.today);
  const known = totalCents > 0;
  // Se manca qualcosa il totale è un minimo: «Almeno 250 €» (P102).
  const missing = missingText(unknownCount, data.vehicles.reduce((sum, v) => sum + v.undated.names.length, 0));
  const total = `${missing ? 'Almeno ' : ''}${formatEuroRounded(totalCents)}`;
  const lines = [
    known ? `Prossimi 12 mesi, ${missing ? 'almeno' : 'circa'} ${formatEuroRounded(monthlyCents ?? 0)} al mese` : NO_PRICES,
    ...(missing ? [missing] : []),
  ];
  return (
    <Card>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Spesa prevista${known ? `: ${total}` : ''}. ${lines.join('. ')}. Apri`}
        onPress={() => router.push({ pathname: '/spesa-prevista', params: { veicolo: vehicleId ?? 'tutti' } })}
        android_ripple={{ color: palette.surfaceAlt }}
        style={styles.forecast}>
        <View style={styles.forecastText}>
          <AppText variant="subtitle">Spesa prevista</AppText>
          {known ? <AppText variant="title">{total}</AppText> : null}
          {lines.map((line) => (
            <AppText key={line} variant="caption">
              {line}
            </AppText>
          ))}
        </View>
        <Icon name="chevron_right" color={palette.textSecondary} />
      </Pressable>
    </Card>
  );
}

function ArrowButton({
  icon,
  label,
  disabled,
  onPress,
}: {
  icon: IconName;
  label: string;
  disabled: boolean;
  onPress: () => void;
}) {
  const palette = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={8}
      style={({ pressed }) => [
        styles.arrow,
        { backgroundColor: pressed ? palette.surfaceAlt : 'transparent', opacity: disabled ? 0.3 : 1 },
      ]}>
      <Icon name={icon} size={30} color={palette.text} />
    </Pressable>
  );
}

/**
 * Confronto con l'anno prima (v1.6, P79): «▼ 12% in meno del 2025», in verde se si spende meno,
 * in arancio se si spende di più; con withBase anche l'importo dell'anno prima.
 */
function ComparisonText({ comparison, withBase = false }: { comparison: YearComparison; withBase?: boolean }) {
  const palette = usePalette();
  const color =
    comparison.percent < 0 ? palette.success : comparison.percent > 0 ? palette.warning : palette.textSecondary;
  return (
    <AppText variant="caption" color={color}>
      {withBase ? `${formatComparison(comparison)} (${formatComparisonBase(comparison)})` : formatComparison(comparison)}
    </AppText>
  );
}

/** Una categoria: icona, nome, importo, barra lunga in proporzione alla categoria più cara, %. */
function CategoryRow({
  total,
  comparison,
  maxCents,
  onPress,
}: {
  total: CategoryTotal;
  comparison: YearComparison | null;
  maxCents: number;
  onPress: () => void;
}) {
  const palette = usePalette();
  const categoryOf = useCategoryInfo();
  const label = costCategoryLabel(total.category, (key) => categoryOf(key).label);
  const share = maxCents > 0 ? (total.cents / maxCents) * 100 : 0;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${formatEuro(total.cents)}, ${formatPercent(total.percentTenths)} del totale, ${total.count} ${
        total.count === 1 ? 'spesa' : 'spese'
      }${comparison ? `, ${formatComparison(comparison).replace(/^[▼▲=] /, '')}` : ''}`}
      onPress={onPress}
      android_ripple={{ color: palette.surfaceAlt }}
      style={styles.catRow}>
      <CostBubble category={total.category} size={36} />
      <View style={styles.catBody}>
        <View style={styles.catLine}>
          <AppText numberOfLines={1} style={styles.flex}>
            {label}
          </AppText>
          <AppText variant="label" color={palette.text}>
            {formatEuro(total.cents)}
          </AppText>
        </View>
        <View style={styles.catLine}>
          <View style={styles.barSlot}>
            <View style={[styles.bar, { width: `${Math.max(share, 1)}%`, backgroundColor: palette.primary }]} />
          </View>
          <AppText variant="caption" style={styles.percent}>
            {formatPercent(total.percentTenths)}
          </AppText>
        </View>
        {comparison ? <ComparisonText comparison={comparison} /> : null}
      </View>
      <Icon name="chevron_right" color={palette.muted} />
    </Pressable>
  );
}

/** Colonne dei totali per anno; l'anno scelto è evidenziato, gli altri in grigio. */
function YearsChart({
  totals,
  selected,
  range,
  onSelect,
}: {
  totals: { year: number; cents: number }[];
  selected: number;
  range: { first: number; last: number };
  onSelect: (year: number) => void;
}) {
  const palette = usePalette();
  const max = Math.max(0, ...totals.map((t) => t.cents));
  if (max === 0) {
    return <AppText color={palette.textSecondary}>Nessuna spesa in questi anni.</AppText>;
  }
  return (
    <View style={styles.chart}>
      {totals.map((t) => {
        const isSelected = t.year === selected;
        const selectable = t.year >= range.first && t.year <= range.last;
        const height = t.cents > 0 ? Math.max(Math.round((t.cents / max) * CHART_HEIGHT), 2) : 0;
        const textColor = isSelected ? palette.text : palette.textSecondary;
        return (
          <Pressable
            key={t.year}
            accessibilityRole="button"
            accessibilityLabel={`${t.year}: ${formatEuro(t.cents)}`}
            accessibilityState={{ selected: isSelected, disabled: !selectable }}
            disabled={!selectable}
            onPress={() => onSelect(t.year)}
            style={styles.colSlot}>
            {/* Con i caratteri grandi l'importo si rimpicciolisce invece di essere tagliato. */}
            <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={[styles.colLabel, { color: textColor }]}>
              {formatEuroRounded(t.cents)}
            </Text>
            <View style={[styles.column, { height, backgroundColor: isSelected ? palette.primary : palette.muted }]} />
            <View style={[styles.baseline, { backgroundColor: palette.border }]} />
            <AppText variant="label" color={textColor} style={isSelected ? styles.bold : undefined}>
              {String(t.year)}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  gap: { gap: SPACING.md },
  flex: { flex: 1 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: SPACING.xl },
  yearRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  arrow: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  total: { gap: 2 },
  forecast: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  forecastText: { flex: 1, gap: 2 },
  catRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md, minHeight: 56, paddingVertical: SPACING.xs },
  catBody: { flex: 1, gap: SPACING.xs },
  catLine: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  barSlot: { flex: 1, height: 10 },
  // Estremità arrotondata, lato della base dritto.
  bar: { height: 10, borderTopRightRadius: 4, borderBottomRightRadius: 4 },
  percent: { minWidth: 56, textAlign: 'right', fontVariant: ['tabular-nums'] },
  chart: { flexDirection: 'row', alignItems: 'flex-end', minHeight: CHART_HEIGHT + 56 },
  colLabel: { fontSize: 13, lineHeight: 18, alignSelf: 'stretch', textAlign: 'center' },
  colSlot: { flex: 1, alignItems: 'center', gap: SPACING.xs },
  column: { width: 24, borderTopLeftRadius: 4, borderTopRightRadius: 4, marginBottom: -SPACING.xs },
  baseline: { alignSelf: 'stretch', height: StyleSheet.hairlineWidth * 2 },
  bold: { fontWeight: '700' },
});
