/**
 * Andamento dei consumi (P111): si apre dalla scheda Rifornimenti, come «Prezzo al litro». Scelte
 * dell'utente del 28/12/2026:
 * - un grafico con un punto per ogni pieno che chiude un tratto, in km/l; sopra si passa a l/100 km;
 * - nelle auto a GPL si sceglie il carburante e il consumo è indicativo, senza avviso;
 * - se si consuma più del solito, in cima c'è l'avviso con le cause più comuni.
 * Tutto per il veicolo scelto. I calcoli sono in domain/consumption-trend.ts e domain/fuel.ts.
 */
import { Stack, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ConsumptionWarning } from '@/components/consumption-warning';
import { ValueChart } from '@/components/price-chart';
import { AppText, Card, ChoiceField, Screen } from '@/components/ui';
import { listFuelEntries } from '@/db/fuel';
import { useDb } from '@/db/provider';
import { today } from '@/domain/clock';
import {
  consumptionPoints,
  consumptionRange,
  consumptionTenths,
  consumptionTrend,
  formatConsumptionIn,
  type ConsumptionPoint,
  type ConsumptionUnit,
} from '@/domain/consumption-trend';
import {
  consumptionNote,
  formatConsumption,
  neededForConsumption,
  formatLiters,
  FUEL_KIND_LABELS,
  oneDecimal,
  priceFuels,
  totalConsumption,
  type FuelEntry,
  type FuelKind,
  type PricePeriod,
} from '@/domain/fuel';
import { formatDate, formatKm, groupThousands } from '@/domain/format';
import { useAppState } from '@/state/app-state';
import { SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

const UNITS: readonly { value: ConsumptionUnit; label: string }[] = [
  { value: 'km_l', label: 'km/l' },
  { value: 'l_100', label: 'l/100 km' },
];

const PERIODS: readonly { value: PricePeriod; label: string }[] = [
  { value: 'anno', label: 'Ultimi 12 mesi' },
  { value: 'tutto', label: 'Tutto' },
];

export default function ConsumptionScreen() {
  const db = useDb();
  const palette = usePalette();
  const { selectedVehicle, dataVersion } = useAppState();
  const [entries, setEntries] = useState<FuelEntry[] | null>(null);
  const [chosenFuel, setChosenFuel] = useState<FuelKind | null>(null);
  const [unit, setUnit] = useState<ConsumptionUnit>('km_l');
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

  const points = consumptionPoints(entries, fuel, period, day);
  const average = totalConsumption(points.map((p) => p.segment));
  const trend = consumptionTrend(entries, selectedVehicle.fuelType, day);
  const note = consumptionNote(selectedVehicle.fuelType, entries, points.map((p) => p.segment));
  // Il punto scelto; se non c'è più (altro carburante o periodo), l'ultimo pieno.
  const selected = points.find((p) => p.id === chosenId) ?? points[points.length - 1] ?? null;
  const fuelLabel = FUEL_KIND_LABELS[fuel];
  const byKmPerLiter = (p: ConsumptionPoint) => p.segment.distanceKm / p.segment.litersCl;
  const fulls = `${groupThousands(points.length)} ${points.length === 1 ? 'pieno' : 'pieni'}`;

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Consumi' }} />
      <AppText variant="caption">{selectedVehicle.name}</AppText>

      {trend?.high ? <ConsumptionWarning trend={trend} explain /> : null}

      {fuels.length > 1 ? (
        <ChoiceField<FuelKind>
          label="Carburante"
          options={fuels.map((k) => ({ value: k, label: FUEL_KIND_LABELS[k] }))}
          value={fuel}
          onChange={setChosenFuel}
        />
      ) : null}
      <ChoiceField<ConsumptionUnit> label="Misura" options={UNITS} value={unit} onChange={setUnit} />
      <ChoiceField<PricePeriod> label="Periodo" options={PERIODS} value={period} onChange={setPeriod} />

      <Card style={styles.card}>
        {average && selected ? (
          <>
            <View>
              <AppText variant="caption">
                {`${fuelLabel}, consumo medio ${period === 'anno' ? 'negli ultimi 12 mesi' : 'in tutto'}`}
              </AppText>
              <AppText variant="big">{formatConsumptionIn(average, unit)}</AppText>
              <AppText variant="caption">{`su ${fulls}`}</AppText>
              {note ? <AppText variant="caption">{note}</AppText> : null}
            </View>
            {points.length > 1 ? (
              <>
                <ValueChart
                  points={points.map((p) => ({ id: p.id, date: p.date, value: consumptionTenths(p.segment, unit) }))}
                  range={consumptionRange(points.map((p) => consumptionTenths(p.segment, unit)))}
                  formatTick={oneDecimal}
                  selectedId={selected.id}
                  onSelect={setChosenId}
                  accessibilityLabel={`Grafico dei consumi, ${fuelLabel}: ${fulls}. Scorri su o giù per passare da un pieno all'altro.`}
                />
                <AppText variant="caption">
                  {unit === 'km_l' ? "Più la linea è alta, meno consuma l'auto." : "Più la linea è alta, più consuma l'auto."}
                </AppText>
              </>
            ) : (
              <AppText color={palette.textSecondary}>
                Con un consumo solo non c&apos;è ancora un andamento: il grafico compare dal prossimo pieno.
              </AppText>
            )}
            <View style={[styles.selected, { backgroundColor: palette.surfaceAlt }]}>
              <AppText variant="label">{`${formatDate(selected.date)} · ${formatConsumption(selected.segment)}`}</AppText>
              <AppText variant="caption">
                {`${formatKm(selected.segment.distanceKm)} con ${formatLiters(selected.segment.litersCl)}`}
              </AppText>
              {points.length > 1 ? <AppText variant="caption">Tocca un altro punto per vedere quel pieno.</AppText> : null}
            </View>
            {points.length > 1 ? (
              <View style={styles.extremes}>
                <Extreme
                  label="Ha consumato meno"
                  point={points.reduce((best, p) => (byKmPerLiter(p) > byKmPerLiter(best) ? p : best))}
                  unit={unit}
                />
                <Extreme
                  label="Ha consumato di più"
                  point={points.reduce((worst, p) => (byKmPerLiter(p) < byKmPerLiter(worst) ? p : worst))}
                  unit={unit}
                />
              </View>
            ) : null}
          </>
        ) : (
          <AppText color={palette.textSecondary}>
            {period === 'anno' && consumptionPoints(entries, fuel, 'tutto', day).length > 0
              ? 'Nessun consumo negli ultimi 12 mesi. Scegli «Tutto» per vedere quelli più vecchi.'
              : `Ancora nessun consumo: ${neededForConsumption(fuel, fuels.includes('gpl'))}.`}
          </AppText>
        )}
      </Card>
    </Screen>
  );
}

function Extreme({ label, point, unit }: { label: string; point: ConsumptionPoint; unit: ConsumptionUnit }) {
  return (
    <View style={styles.extreme}>
      <AppText variant="caption">{label}</AppText>
      <AppText variant="label">{formatConsumptionIn(point.segment, unit)}</AppText>
      <AppText variant="caption">{formatDate(point.date)}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: SPACING.md },
  selected: { borderRadius: 8, padding: SPACING.md, gap: 2 },
  extremes: { flexDirection: 'row', gap: SPACING.md },
  extreme: { flex: 1, gap: 2 },
});
