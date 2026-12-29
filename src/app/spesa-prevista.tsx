/**
 * «Spesa prevista» (SPEC.md §4.2 e §7.7, P91): quanto si spenderà nei prossimi 12 mesi o fino al 31
 * dicembre. Si apre dal riquadro nei Costi con `veicolo` ('tutti' = tutte le auto non archiviate).
 * Elenco per data, con le già scadute in cima e il carburante in fondo; toccando una voce si apre la
 * sua scadenza. I calcoli sono in domain/forecast.ts.
 */
import { router, useLocalSearchParams } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { dueFeminine, openDue } from '@/components/due-row';
import { AppText, Card, ChoiceField, Icon, Screen } from '@/components/ui';
import { UndatedCard } from '@/components/undated-card';
import { AdminBubble, CategoryBubble, CostBubble } from '@/components/visuals';
import type { DueForecastSource } from '@/db/forecast';
import { undatedText } from '@/db/dues';
import { formatEuroRounded } from '@/domain/costs';
import { buildForecast, forecastWhen, missingText, NO_PRICES, type ForecastItem, type ForecastPeriod } from '@/domain/forecast';
import { formatDate, formatEuro } from '@/domain/format';
import { useAppState } from '@/state/app-state';
import { useForecast } from '@/state/use-forecast';
import { SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

const UNKNOWN = 'importo non noto';

export default function ForecastScreen() {
  const palette = usePalette();
  const { vehicles } = useAppState();
  const { veicolo } = useLocalSearchParams<{ veicolo?: string }>();
  const [period, setPeriod] = useState<ForecastPeriod>('mesi12');

  const active = vehicles.filter((v) => !v.archived);
  const chosen = !veicolo || veicolo === 'tutti' ? active : active.filter((v) => v.id === veicolo);
  const single = chosen.length === 1;
  const names = new Map(chosen.map((v) => [v.id, v.name]));
  const { data, error } = useForecast(chosen.map((v) => v.id));

  if (error) {
    return (
      <Screen>
        <AppText variant="subtitle">Errore nel calcolare la spesa prevista</AppText>
        <AppText>{error}</AppText>
      </Screen>
    );
  }
  if (!data) return <Screen>{null}</Screen>;

  const forecast = buildForecast(data.vehicles, period, data.today);
  const jobUnknown = forecast.items.some((i) => i.source.cents === null && i.source.due.kind !== 'scadenza');
  // Le auto senza registro dei rifornimenti (metano, elettrico) non contano per il carburante.
  const known = forecast.fuelKnown;
  const withFuel = known + forecast.fuelUnknown.length;
  const undated = data.vehicles.flatMap((v) => {
    const text = undatedText(v.undated);
    return text ? [{ id: v.id, ...text }] : [];
  });
  // Se manca qualcosa il totale è un minimo: «Almeno 250 €» (P102).
  const missing = missingText(forecast.unknownCount, data.vehicles.reduce((sum, v) => sum + v.undated.names.length, 0));

  return (
    <Screen>
      <Card style={styles.gap}>
        <ChoiceField<ForecastPeriod>
          label="Periodo"
          options={[
            { value: 'mesi12', label: 'Prossimi 12 mesi' },
            { value: 'anno', label: 'Fino al 31 dicembre' },
          ]}
          value={period}
          onChange={setPeriod}
        />
        <View style={styles.total}>
          <AppText variant="caption">{single ? chosen[0].name : 'Tutte le auto, senza quelle archiviate'}</AppText>
          {forecast.totalCents > 0 ? (
            <AppText variant="big">{`${missing ? 'Almeno ' : ''}${formatEuroRounded(forecast.totalCents)}`}</AppText>
          ) : (
            <AppText variant="subtitle">{NO_PRICES}</AppText>
          )}
          {forecast.monthlyCents !== null && forecast.monthlyCents > 0 ? (
            <AppText variant="caption">{`${missing ? 'almeno' : 'circa'} ${formatEuroRounded(forecast.monthlyCents)} al mese`}</AppText>
          ) : null}
          {missing ? <AppText variant="caption">{missing}</AppText> : null}
          <AppText variant="caption">Per ogni voce vale l&apos;ultimo prezzo che hai pagato.</AppText>
        </View>
      </Card>

      {forecast.items.length > 0 || withFuel > 0 ? (
        <Card style={styles.list}>
          {forecast.items.map((item, i) => (
            <ForecastRow
              key={`${item.source.id}-${i}`}
              item={item}
              vehicleName={single ? null : (names.get(item.source.vehicleId) ?? null)}
              last={withFuel === 0 && i === forecast.items.length - 1}
            />
          ))}
          {withFuel > 0 ? (
            <Row
              leading={<CostBubble category="carburante" size={36} />}
              title="Carburante"
              subtitle={
                known === 0
                  ? 'Servono almeno 3 mesi di rifornimenti'
                  : forecast.fuelUnknown.length > 0
                    ? `Stima dai rifornimenti di ${known} auto su ${withFuel}`
                    : 'Stima dai tuoi rifornimenti'
              }
              cents={forecast.fuelCents}
              estimate
              last
              onPress={() => router.navigate('/rifornimenti')}
            />
          ) : null}
        </Card>
      ) : null}

      {forecast.withoutEstimate > 0 ? (
        <AppText variant="caption" color={palette.textSecondary}>
          {`${forecast.withoutEstimate === 1 ? '1 lavoro a km non è' : `${forecast.withoutEstimate} lavori a km non sono`} in elenco: aggiorna i km di tanto in tanto, così posso stimare quando toccherà.`}
        </AppText>
      ) : null}

      {undated.map((u) => (
        <UndatedCard
          key={u.id}
          title={u.title}
          caption={single ? u.caption : (names.get(u.id) ?? u.caption)}
          vehicleId={u.id}
          from="scadenze"
        />
      ))}

      <AppText variant="caption">
        {`Fino al ${formatDate(forecast.end)}.`}
        {jobUnknown ? " Se in un intervento c'erano più lavori con un costo solo, il prezzo del singolo lavoro non si può sapere." : null}
      </AppText>
    </Screen>
  );
}

function ForecastRow({
  item,
  vehicleName,
  last,
}: {
  item: ForecastItem<DueForecastSource>;
  vehicleName: string | null;
  last: boolean;
}) {
  const palette = usePalette();
  const { due, title, cents, vehicleId } = item.source;
  const feminine = dueFeminine(due);
  const plan = due.kind === 'tagliando' ? due.group.tagliando.plan : due.kind === 'piano' ? due.plan : null;
  return (
    <Row
      leading={
        due.kind === 'scadenza' ? (
          <AdminBubble type={due.deadline.type} icon={due.deadline.icon} size={36} />
        ) : plan ? (
          <CategoryBubble category={plan.category} templateItemKey={plan.templateItemKey} icon={plan.icon} size={36} />
        ) : null
      }
      title={title}
      subtitle={forecastWhen(item, feminine)}
      subtitleColor={item.state === 'scaduta' ? palette.danger : item.state === 'probabile' ? palette.warning : undefined}
      extra={vehicleName}
      cents={cents}
      last={last}
      onPress={() => openDue(due, vehicleId)}
    />
  );
}

/** Una riga: icona, nome, quando, e a destra l'importo o «importo non noto». */
function Row({
  leading,
  title,
  subtitle,
  subtitleColor,
  extra = null,
  cents,
  estimate = false,
  last = false,
  onPress,
}: {
  leading: ReactNode;
  title: string;
  subtitle: string;
  subtitleColor?: string;
  extra?: string | null;
  cents: number | null;
  /** Un importo stimato si arrotonda all'euro. */
  estimate?: boolean;
  /** L'ultima riga non ha la linea sotto. */
  last?: boolean;
  onPress: () => void;
}) {
  const palette = usePalette();
  const amount = cents === null ? UNKNOWN : estimate ? formatEuroRounded(cents) : formatEuro(cents);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[title, extra, subtitle, amount].filter(Boolean).join(', ')}
      onPress={onPress}
      android_ripple={{ color: palette.surfaceAlt }}
      style={[styles.row, last ? null : { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: palette.border }]}>
      {leading}
      <View style={styles.text}>
        <AppText numberOfLines={2} style={styles.bold}>
          {title}
        </AppText>
        <AppText variant="caption" color={subtitleColor}>
          {subtitle}
        </AppText>
        {extra ? <AppText variant="caption">{extra}</AppText> : null}
      </View>
      <AppText
        variant={cents === null ? 'caption' : 'label'}
        color={cents === null ? palette.textSecondary : palette.text}
        style={cents === null ? styles.unknown : undefined}>
        {cents === null ? 'importo\nnon noto' : amount}
      </AppText>
      <Icon name="chevron_right" color={palette.muted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  gap: { gap: SPACING.md },
  total: { gap: 2 },
  list: { paddingVertical: 0 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    minHeight: 60,
    paddingVertical: SPACING.sm,
  },
  text: { flex: 1, gap: 2 },
  bold: { fontWeight: '600' },
  unknown: { textAlign: 'right' },
});
