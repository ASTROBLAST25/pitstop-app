/**
 * Storico dei km (SPEC.md §4.2, «Storico dei km», decisa il 20/12/2026): si apre toccando i km
 * nella Home, per il veicolo selezionato.
 * - Grafico dei km nel tempo: «Tutto», «1 anno», «6 mesi»; le letture «Da controllare» in giallo.
 *   Con meno di 2 letture: «Servono almeno due letture per vedere il grafico» e «Aggiorna km».
 * - Km fatti per anno e, sotto, per mese, stimati (≈) dalle letture più vicine.
 * - Tutte le letture, dalla più recente, con il filtro per anno. Si eliminano solo quelle manuali.
 */
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';

import { KmChart } from '@/components/km-chart';
import { FilterChips } from '@/components/list-filters';
import { ReadingRow, removeReading } from '@/components/readings';
import { AppText, Button, Card, ChoiceField, ListRow, Screen, SectionTitle } from '@/components/ui';
import { listReadings, type StoredReading } from '@/db/odometer';
import { useDb } from '@/db/provider';
import { today } from '@/domain/clock';
import { groupThousands } from '@/domain/format';
import { sortReadings } from '@/domain/odometer';
import { chartReadings, kmByYear, readingsToCheck, type ChartRange } from '@/domain/odometer-history';
import { MONTH_NAMES } from '@/domain/year-recap';
import { useAppState } from '@/state/app-state';
import { SPACING } from '@/theme/colors';

const RANGES: { value: ChartRange; label: string }[] = [
  { value: 'tutto', label: 'Tutto' },
  { value: 'anno', label: '1 anno' },
  { value: 'sei_mesi', label: '6 mesi' },
];

const approxKm = (km: number) => `≈ ${groupThousands(km)} km`;
const monthLabel = (month: string) => MONTH_NAMES[Number(month.slice(5, 7)) - 1];

export default function KmHistoryScreen() {
  const db = useDb();
  const { selectedVehicle, refresh, dataVersion } = useAppState();
  const [readings, setReadings] = useState<StoredReading[] | null>(null);
  const [range, setRange] = useState<ChartRange>('tutto');
  // undefined = scelta non ancora fatta: con più anni si parte dall'ultimo (l'elenco dei mesi resta corto).
  const [year, setYear] = useState<string | null | undefined>(undefined);

  const vehicleId = selectedVehicle?.id ?? null;
  useFocusEffect(
    useCallback(() => {
      let active = true;
      if (vehicleId) {
        listReadings(db, vehicleId).then((list) => {
          if (active) setReadings(list);
        });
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
      <Screen>
        <AppText>Nessuna auto attiva: aggiungine una dalla Home.</AppText>
      </Screen>
    );
  }
  if (readings === null) return <Screen>{null}</Screen>;

  const toCheck = readingsToCheck(readings);
  const flagged = new Set(toCheck.keys());
  const shown = chartReadings(readings, range, today(), flagged);
  const years = kmByYear(readings);
  const readingYears = [...new Set(readings.map((r) => r.date.slice(0, 4)))].sort().reverse();
  // Si può scegliere anche un anno senza letture ma con km stimati.
  const chipYears = [...new Set([...readingYears, ...years.map((y) => y.year)])].sort().reverse();
  const activeYear =
    year === undefined
      ? chipYears.length > 1
        ? readingYears[0]
        : null
      : year !== null && chipYears.includes(year)
        ? year
        : null;
  const list = sortReadings(readings)
    .reverse()
    .filter((r) => activeYear === null || r.date.startsWith(activeYear));
  const monthYears = years.filter((y) => activeYear === null || y.year === activeYear);
  const remove = (reading: StoredReading) => removeReading(db, reading, refresh);

  return (
    <Screen>
      <AppText>{`Letture dei km di ${selectedVehicle.name}.`}</AppText>

      {readings.length < 2 ? (
        <Card style={{ gap: SPACING.md }}>
          <AppText>Servono almeno due letture per vedere il grafico.</AppText>
          <Button label="Aggiorna km" icon="speed" onPress={() => router.push('/km')} />
        </Card>
      ) : (
        <Card style={{ gap: SPACING.sm }}>
          <ChoiceField<ChartRange> label="Periodo" options={RANGES} value={range} onChange={setRange} />
          {shown.length < 2 ? (
            <AppText variant="caption">Meno di due letture in questo periodo: scegli «Tutto».</AppText>
          ) : shown[0].date === shown[shown.length - 1].date ? (
            // Tutte dello stesso giorno: il grafico sarebbe una riga verticale sul bordo.
            <AppText variant="caption">Le letture di questo periodo sono tutte dello stesso giorno: il grafico si vede con letture di giorni diversi.</AppText>
          ) : (
            <KmChart readings={shown} toCheck={flagged} />
          )}
          {shown.some((r) => flagged.has(r.id)) ? (
            <AppText variant="caption">Punto giallo: lettura da controllare (vedi l&apos;elenco qui sotto).</AppText>
          ) : null}
        </Card>
      )}

      {years.length > 0 ? (
        <View>
          <SectionTitle>Km fatti per anno</SectionTitle>
          {years.map((y) => (
            <ListRow key={y.year} title={y.year} right={approxKm(y.km)} />
          ))}
        </View>
      ) : null}

      {chipYears.length > 1 ? (
        <FilterChips
          label="Anno"
          allLabel="Tutti gli anni"
          options={chipYears.map((y) => ({ value: y, label: y }))}
          value={activeYear}
          onChange={setYear}
        />
      ) : null}

      {monthYears.length > 0 ? (
        <View>
          <SectionTitle>Km fatti per mese</SectionTitle>
          {monthYears.map((y, i) => (
            <View key={y.year}>
              {activeYear === null && years.length > 1 ? (
                <AppText
                  style={{ fontWeight: '700', marginTop: i === 0 ? SPACING.md : SPACING.xl, marginBottom: SPACING.sm }}
                >
                  {y.year}
                </AppText>
              ) : null}
              {y.months.map((m) => (
                <ListRow key={m.month} title={monthLabel(m.month)} right={approxKm(m.km)} />
              ))}
            </View>
          ))}
          <AppText variant="caption">I km dei mesi sono stimati dalle letture più vicine.</AppText>
        </View>
      ) : null}

      <View>
        <SectionTitle>{activeYear ? `Letture del ${activeYear}` : 'Tutte le letture'}</SectionTitle>
        {list.length === 0 ? <AppText variant="caption">Nessuna lettura.</AppText> : null}
        {list.map((r) => (
          <ReadingRow key={r.id} reading={r} toCheck={toCheck.get(r.id)} onRemove={remove} />
        ))}
      </View>
    </Screen>
  );
}
