/**
 * «Il tuo anno con l'auto» (v1.6, SPEC.md P79). Si apre dalla scheda Costi («Il tuo <anno>») o
 * dalla notifica del 31/12, con: anno e veicolo ('tutti' = tutti i veicoli, anche archiviati).
 *
 * La scheda del riepilogo si può condividere come immagine (react-native-view-shot + expo-sharing):
 * nell'immagine ci sono il nome dell'auto e i numeri, mai la targa. Lo sfondo della scheda è pieno,
 * così l'immagine non esce trasparente o nera con il tema scuro.
 */
import { Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useCallback, useRef, useState, type ComponentRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { captureRef } from 'react-native-view-shot';

import { notify } from '@/components/confirm';
import { AppText, Button, Icon, Screen, type IconName } from '@/components/ui';
import { useDb } from '@/db/provider';
import { loadYearRecapData } from '@/db/year-recap';
import { APP_NAME } from '@/domain/app-name';
import { today } from '@/domain/clock';
import { costCategoryLabel, formatComparison, formatComparisonBase, formatEuroRounded } from '@/domain/costs';
import { formatKm, groupThousands } from '@/domain/format';
import { FUEL_KIND_LABELS, formatConsumption } from '@/domain/fuel';
import { MONTH_NAMES, yearRecap, type YearRecap } from '@/domain/year-recap';
import { useAppState, useCategoryInfo } from '@/state/app-state';
import { SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

export default function YearRecapScreen() {
  const db = useDb();
  const palette = usePalette();
  const { vehicles, dataVersion } = useAppState();
  const categoryOf = useCategoryInfo();
  const params = useLocalSearchParams<{ anno: string; veicolo: string }>();
  const [recap, setRecap] = useState<YearRecap | null>(null);
  const [failed, setFailed] = useState(false);
  const [sharing, setSharing] = useState(false);
  const cardRef = useRef<ComponentRef<typeof View>>(null);

  const year = Number(params.anno);
  const validYear = Number.isInteger(year) && year > 1900 && year < 3000;
  const vehicleId = !params.veicolo || params.veicolo === 'tutti' ? null : params.veicolo;
  const vehicle = vehicleId ? vehicles.find((v) => v.id === vehicleId) : null;
  const scopeLabel = vehicleId ? (vehicle?.name ?? '') : 'tutti i veicoli';
  const title = validYear ? `Il tuo ${year}` : 'Il tuo anno';

  useFocusEffect(
    useCallback(() => {
      if (!validYear) return;
      let active = true;
      loadYearRecapData(db, vehicleId)
        .then((data) => {
          if (active) setRecap(yearRecap({ ...data, year, today: today(), single: vehicleId !== null }));
        })
        .catch(() => {
          if (active) setFailed(true);
        });
      return () => {
        active = false;
      };
      // dataVersion: ricarica dopo ogni modifica ai dati
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [db, vehicleId, year, validYear, dataVersion]),
  );

  const share = async () => {
    setSharing(true);
    try {
      const uri = await captureRef(cardRef, { format: 'png', quality: 1, result: 'tmpfile' });
      await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: `Condividi ${title}` });
    } catch (e) {
      notify('Immagine non creata', e instanceof Error ? e.message : String(e));
    } finally {
      setSharing(false);
    }
  };

  if (!validYear || (vehicleId !== null && !vehicle) || failed) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Il tuo anno' }} />
        <AppText>{failed ? 'Non è stato possibile leggere i dati. Riprova.' : 'Riepilogo non trovato.'}</AppText>
      </Screen>
    );
  }
  if (recap === null) {
    return (
      <View style={{ flex: 1, backgroundColor: palette.background }}>
        <Stack.Screen options={{ title: 'Il tuo anno' }} />
      </View>
    );
  }

  const rows: { icon: IconName; text: string; detail?: string | null; detailColor?: string }[] = [];
  if (recap.kmDriven !== null) rows.push({ icon: 'speed', text: `${formatKm(recap.kmDriven)} fatti` });
  if (recap.totalCents > 0) {
    rows.push({
      icon: 'payments',
      text: `${formatEuroRounded(recap.totalCents)} spesi`,
      detail: recap.comparison
        ? `${formatComparison(recap.comparison)} (${formatComparisonBase(recap.comparison)})`
        : null,
      // Come nei Costi: verde se si spende meno, arancio se di più.
      detailColor: recap.comparison
        ? recap.comparison.percent < 0
          ? palette.success
          : recap.comparison.percent > 0
            ? palette.warning
            : undefined
        : undefined,
    });
  }
  if (recap.fuelCount > 0) {
    rows.push({
      icon: 'local_gas_station',
      text: `${recap.fuelCount} ${recap.fuelCount === 1 ? 'rifornimento' : 'rifornimenti'} · ${groupThousands(
        Math.round(recap.fuelLitersCl / 100),
      )} litri`,
    });
  }
  for (const c of recap.consumption) {
    rows.push({
      icon: 'show_chart',
      // Con più carburanti o con la nota delle bifuel si dice sempre di quale carburante è.
      text: `Consumo medio${recap.consumption.length > 1 || c.note ? ` (${FUEL_KIND_LABELS[c.fuel]})` : ''}: ${formatConsumption(c.consumption)}`,
      detail: c.note,
    });
  }
  if (recap.station) {
    rows.push({
      icon: 'place',
      text: `Il tuo distributore: ${recap.station.name}`,
      detail: `${recap.station.count} ${recap.station.count === 1 ? 'volta' : 'volte'}`,
    });
  }
  if (recap.topMonth) {
    rows.push({
      icon: 'calendar_month',
      text: `Il mese più caro: ${MONTH_NAMES[recap.topMonth.month - 1]}`,
      detail: formatEuroRounded(recap.topMonth.cents),
    });
  }
  if (recap.topCategory) {
    rows.push({
      icon: 'leaderboard',
      text: `Il gruppo più caro: ${costCategoryLabel(recap.topCategory.category, (key) => categoryOf(key).label)}`,
      detail: formatEuroRounded(recap.topCategory.cents),
    });
  }
  if (recap.serviceCount > 0) {
    rows.push({
      icon: 'build',
      text: `${recap.serviceCount} ${recap.serviceCount === 1 ? 'intervento' : 'interventi'}`,
    });
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Il tuo anno' }} />
      {/* collapsable={false}: Android deve tenere questa View perché captureRef la trovi. */}
      <View
        ref={cardRef}
        collapsable={false}
        style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        <View style={styles.head}>
          <Icon name="star" size={32} color={palette.primary} />
          <View style={styles.flex}>
            <AppText variant="title">{title}</AppText>
            <AppText variant="caption">{scopeLabel}</AppText>
          </View>
        </View>
        {recap.hasData ? (
          rows.map((row) => (
            <View key={row.text} style={styles.row}>
              <Icon name={row.icon} color={palette.primary} />
              <View style={styles.flex}>
                <AppText>{row.text}</AppText>
                {row.detail ? (
                  <AppText variant="caption" color={row.detailColor}>
                    {row.detail}
                  </AppText>
                ) : null}
              </View>
            </View>
          ))
        ) : (
          <AppText color={palette.textSecondary}>{`Nel ${year} non hai registrato niente.`}</AppText>
        )}
        <AppText variant="caption" style={styles.brand}>
          {APP_NAME}
        </AppText>
      </View>

      {recap.hasData ? (
        <Button
          label={sharing ? 'Preparo l’immagine…' : 'Condividi come immagine'}
          icon="share"
          variant="secondary"
          disabled={sharing}
          onPress={share}
        />
      ) : null}
      {recap.hasData && year === Number(today().slice(0, 4)) ? (
        <AppText variant="caption">L&apos;anno non è ancora finito: i numeri arrivano fino a oggi.</AppText>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 16, padding: SPACING.lg, gap: SPACING.md },
  head: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md, marginBottom: SPACING.xs },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: SPACING.md },
  flex: { flex: 1, gap: 2 },
  brand: { textAlign: 'right' },
});
