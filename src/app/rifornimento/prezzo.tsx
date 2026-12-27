/**
 * Prezzo al litro (v1.1, SPEC.md P57): si apre dalla scheda Rifornimenti. Scelte dell'utente del
 * 13/12/2026:
 * - un grafico con un punto per rifornimento, uniti da una linea; toccando un punto si vede sotto;
 * - periodo: ultimi 12 mesi, oppure "Tutto";
 * - nelle auto bifuel si sceglie il carburante (GPL e benzina hanno prezzi troppo diversi per
 *   stare nello stesso grafico);
 * - sotto, i distributori con almeno 2 rifornimenti nell'ultimo anno, dal più conveniente, con il
 *   prezzo medio pagato; nei nomi non contano maiuscole e spazi.
 * Tutto per il veicolo scelto. I calcoli sono in domain/fuel.ts.
 */
import { Stack, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { PriceChart } from '@/components/price-chart';
import { AppText, Card, ChoiceField, ListRow, Screen, SectionTitle } from '@/components/ui';
import { listFuelEntries } from '@/db/fuel';
import { useDb } from '@/db/provider';
import { today } from '@/domain/clock';
import {
  formatMilliPerLiter,
  FUEL_KIND_LABELS,
  priceFuels,
  pricePoints,
  priceStats,
  STATION_MIN_ENTRIES,
  stationPrices,
  type FuelEntry,
  type FuelKind,
  type PricePeriod,
} from '@/domain/fuel';
import { formatDate, groupThousands } from '@/domain/format';
import { useAppState } from '@/state/app-state';
import { SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

const PERIODS: readonly { value: PricePeriod; label: string }[] = [
  { value: 'anno', label: 'Ultimi 12 mesi' },
  { value: 'tutto', label: 'Tutto' },
];

function refuels(count: number): string {
  return `${groupThousands(count)} ${count === 1 ? 'rifornimento' : 'rifornimenti'}`;
}

export default function FuelPriceScreen() {
  const db = useDb();
  const palette = usePalette();
  const { selectedVehicle, dataVersion } = useAppState();
  const [entries, setEntries] = useState<FuelEntry[] | null>(null);
  const [chosenFuel, setChosenFuel] = useState<FuelKind | null>(null);
  const [period, setPeriod] = useState<PricePeriod>('anno');
  const [chosenId, setChosenId] = useState<string | null>(null);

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

  if (!selectedVehicle || entries === null) {
    return <View style={{ flex: 1, backgroundColor: palette.background }} />;
  }

  const day = today();
  const fuels = priceFuels(entries, selectedVehicle.fuelType);
  const fuel = chosenFuel !== null && fuels.includes(chosenFuel) ? chosenFuel : (fuels[0] ?? null);
  if (fuel === null) {
    return (
      <Screen>
        <AppText color={palette.textSecondary}>Nessun rifornimento registrato per «{selectedVehicle.name}».</AppText>
      </Screen>
    );
  }

  const points = pricePoints(entries, fuel, period, day);
  const stats = priceStats(entries, points);
  // Il punto scelto; se non c'è più (altro carburante o periodo), l'ultimo rifornimento.
  const selected = points.find((p) => p.id === chosenId) ?? points[points.length - 1] ?? null;
  const stations = stationPrices(entries, fuel, day);
  const fuelLabel = FUEL_KIND_LABELS[fuel];
  /** Dentro una frase: "benzina", "diesel", "GPL". */
  const fuelWord = fuel === 'gpl' ? fuelLabel : fuelLabel.toLowerCase();
  const periodText = period === 'anno' ? 'negli ultimi 12 mesi' : 'in tutto';

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Prezzo al litro' }} />
      <AppText variant="caption">{selectedVehicle.name}</AppText>

      {fuels.length > 1 ? (
        <ChoiceField<FuelKind>
          label="Carburante"
          options={fuels.map((k) => ({ value: k, label: FUEL_KIND_LABELS[k] }))}
          value={fuel}
          onChange={setChosenFuel}
        />
      ) : null}
      <ChoiceField<PricePeriod> label="Periodo" options={PERIODS} value={period} onChange={setPeriod} />

      <Card style={styles.card}>
        {stats && selected ? (
          <>
            <View>
              <AppText variant="caption">{`${fuelLabel}, prezzo medio pagato ${periodText}`}</AppText>
              <AppText variant="big">{formatMilliPerLiter(stats.averageMilli)}</AppText>
              <AppText variant="caption">{`su ${refuels(points.length)}`}</AppText>
            </View>
            {points.length > 1 ? (
              <PriceChart
                points={points}
                selectedId={selected.id}
                onSelect={setChosenId}
                accessibilityLabel={`Grafico del prezzo, ${fuelLabel}: ${refuels(points.length)}. Scorri su o giù per passare da un rifornimento all'altro.`}
              />
            ) : (
              <AppText color={palette.textSecondary}>
                Con un rifornimento solo non c&apos;è ancora un andamento: il grafico compare dal secondo.
              </AppText>
            )}
            <View style={[styles.selected, { backgroundColor: palette.surfaceAlt }]}>
              <AppText variant="label">{`${formatDate(selected.date)} · ${formatMilliPerLiter(selected.milli)}`}</AppText>
              <AppText variant="caption">{selected.station ? selected.station : 'Distributore non scritto'}</AppText>
              {points.length > 1 ? <AppText variant="caption">Tocca un altro punto per vedere quel rifornimento.</AppText> : null}
            </View>
            {points.length > 1 ? (
              <View style={styles.extremes}>
                <View style={styles.extreme}>
                  <AppText variant="caption">Il più basso</AppText>
                  <AppText variant="label">{formatMilliPerLiter(stats.lowest.milli)}</AppText>
                  <AppText variant="caption">{formatDate(stats.lowest.date)}</AppText>
                </View>
                <View style={styles.extreme}>
                  <AppText variant="caption">Il più alto</AppText>
                  <AppText variant="label">{formatMilliPerLiter(stats.highest.milli)}</AppText>
                  <AppText variant="caption">{formatDate(stats.highest.date)}</AppText>
                </View>
              </View>
            ) : null}
          </>
        ) : (
          <AppText color={palette.textSecondary}>
            {`Nessun rifornimento di ${fuelWord} negli ultimi 12 mesi. Scegli «Tutto» per vedere quelli più vecchi.`}
          </AppText>
        )}
      </Card>

      <SectionTitle>Distributori</SectionTitle>
      <AppText variant="caption">
        {`Prezzo medio ${fuel === 'benzina' ? 'della' : 'del'} ${fuelWord} pagato negli ultimi 12 mesi, dal più conveniente. Qui trovi i distributori dove hai fatto almeno ${STATION_MIN_ENTRIES} rifornimenti.`}
      </AppText>
      {stations.length > 0 ? (
        <View>
          {stations.map((s, i) => (
            <ListRow
              key={s.name}
              title={s.name}
              subtitle={i === 0 && stations.length > 1 ? `${refuels(s.count)} · il più conveniente` : refuels(s.count)}
              right={formatMilliPerLiter(s.averageMilli)}
            />
          ))}
        </View>
      ) : (
        <Card>
          <AppText color={palette.textSecondary}>
            Ancora nessuno. Scrivi il distributore quando aggiungi un rifornimento: qui vedrai quale ti costa meno.
          </AppText>
        </Card>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { gap: SPACING.md },
  selected: { borderRadius: 8, padding: SPACING.md, gap: 2 },
  extremes: { flexDirection: 'row', gap: SPACING.md },
  extreme: { flex: 1, gap: 2 },
});
