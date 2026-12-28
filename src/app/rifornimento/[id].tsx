/**
 * Rifornimento (SPEC.md §6.2, S10): si apre toccando una voce dell'elenco. Dal 22/12/2026 prima si
 * leggono i dati, come per gli interventi (così non si cambia un numero per sbaglio); la matita in
 * alto apre il modulo, «Elimina» è in fondo.
 */
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { confirm, notify } from '@/components/confirm';
import { offerUndo } from '@/components/undo';
import { EditInHeader } from '@/components/header-buttons';
import { AppText, Button, Card, Screen } from '@/components/ui';
import { FuelBubble } from '@/components/visuals';
import { deleteFuelEntry, getFuelEntry, listFuelEntries } from '@/db/fuel';
import { useDb } from '@/db/provider';
import { takeSnapshot } from '@/db/undo';
import { formatDate, formatEuro, formatKm, withArticle } from '@/domain/format';
import {
  consumptionSegments,
  formatConsumption,
  formatLiters,
  formatPricePerLiter,
  FUEL_KIND_LABELS,
  missingConsumptionReason,
  TOO_MANY_KM,
  type ConsumptionSegment,
  type FuelEntry,
} from '@/domain/fuel';
import { useAppState } from '@/state/app-state';
import { SPACING } from '@/theme/colors';

export default function FuelEntryScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const db = useDb();
  const { refresh, dataVersion } = useAppState();
  const [loaded, setLoaded] = useState<{ entry: FuelEntry; segment: ConsumptionSegment | null; noConsumption: string | null } | null>(null);
  const [missing, setMissing] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      (async () => {
        const entry = await getFuelEntry(db, id);
        // Il consumo dipende dai rifornimenti prima di questo, come nell'elenco.
        const all = entry ? await listFuelEntries(db, entry.vehicleId) : [];
        if (!active) return;
        if (!entry) {
          setMissing(true);
          return;
        }
        setLoaded({
          entry,
          segment: consumptionSegments(all).find((s) => s.toId === entry.id) ?? null,
          noConsumption: missingConsumptionReason(all, entry.id),
        });
      })();
      return () => {
        active = false;
      };
      // dataVersion: ricarica dopo ogni modifica ai dati
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [db, id, dataVersion]),
  );

  if (missing) {
    return (
      <Screen>
        <AppText>Questo rifornimento non esiste più.</AppText>
      </Screen>
    );
  }
  if (!loaded) return <Screen>{null}</Screen>;
  const { entry, segment, noConsumption } = loaded;

  const remove = async () => {
    const ok = await confirm(
      'Eliminare il rifornimento?',
      `Il rifornimento ${withArticle('del', entry.date)} verrà eliminato, insieme alla sua lettura dei km.`,
      { confirmLabel: 'Elimina', destructive: true },
    );
    if (!ok) return;
    try {
      const snapshot = await takeSnapshot(db, 'rifornimento', entry.id);
      await deleteFuelEntry(db, entry.id);
      offerUndo(db, 'Rifornimento eliminato', snapshot, refresh);
      await refresh();
      router.back();
    } catch (error) {
      notify('Eliminazione non riuscita', error instanceof Error ? error.message : String(error));
    }
  };

  const rows: [string, string][] = [
    ['Data', formatDate(entry.date)],
    ['Km', formatKm(entry.km)],
    ['Litri', formatLiters(entry.litersCl)],
    ['Importo', formatEuro(entry.totalCents)],
    ['Prezzo', formatPricePerLiter(entry.totalCents, entry.litersCl)],
    ['Pieno', entry.isFull ? 'Sì' : 'No, parziale'],
    ...(entry.missedPrevious ? [] : ([['Consumo', segment ? formatConsumption(segment) : (noConsumption ?? '—')]] as [string, string][])),
    ['Distributore', entry.station ?? '—'],
  ];

  return (
    <Screen>
      <EditInHeader href={{ pathname: '/rifornimento/modifica/[id]', params: { id: entry.id } }} />
      <Card>
        <View style={styles.titleRow}>
          <FuelBubble fuel={entry.fuel} size={48} />
          <AppText variant="title" style={styles.flex}>
            {FUEL_KIND_LABELS[entry.fuel]}
          </AppText>
        </View>
        {rows.map(([label, value]) => (
          <View key={label} style={styles.dataRow}>
            <AppText variant="label">{label}</AppText>
            <AppText style={styles.value}>{value}</AppText>
          </View>
        ))}
        {entry.missedPrevious ? <AppText variant="caption">Dopo un rifornimento saltato: il calcolo dei consumi riparte da qui.</AppText> : null}
        {noConsumption === TOO_MANY_KM ? (
          <AppText variant="caption">
            {`Forse una parte dei km è stata fatta ${entry.fuel === 'gpl' ? 'a benzina' : 'a GPL'}, o manca un rifornimento. Gli altri consumi non cambiano.`}
          </AppText>
        ) : null}
        {entry.notes ? (
          <View style={styles.notes}>
            <AppText variant="label">Note</AppText>
            <AppText>{entry.notes}</AppText>
          </View>
        ) : null}
      </Card>
      <Button label="Elimina rifornimento" icon="delete" variant="danger" onPress={remove} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md, marginBottom: SPACING.sm },
  flex: { flex: 1 },
  dataRow: { flexDirection: 'row', justifyContent: 'space-between', gap: SPACING.md, paddingVertical: 2 },
  value: { flex: 1, textAlign: 'right' },
  notes: { gap: SPACING.xs, marginTop: SPACING.sm },
});
