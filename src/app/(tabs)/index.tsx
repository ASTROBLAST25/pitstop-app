/**
 * Home (SPEC.md §6.2, S1) — versione della fase 1:
 * scheda del veicolo con i km attuali e gli altri veicoli attivi.
 * Prossime scadenze e avvisi arriveranno con le fasi 3–5.
 */
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText, Button, Card, Icon, ListRow, Screen, SectionTitle } from '@/components/ui';
import { getCurrentKm } from '@/db/odometer';
import { useDb } from '@/db/provider';
import type { IsoDate } from '@/domain/clock';
import { formatDate, formatKm } from '@/domain/format';
import { findTemplate } from '@/domain/templates';
import { FUEL_LABELS, vehicleDescription } from '@/domain/vehicle';
import { useAppState } from '@/state/app-state';
import { RADIUS, SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

export default function HomeScreen() {
  const db = useDb();
  const palette = usePalette();
  const { selectedVehicle, activeVehicles, vehicles, selectVehicle, dataVersion } = useAppState();
  const [km, setKm] = useState<{ km: number; date: IsoDate } | null>(null);

  const vehicleId = selectedVehicle?.id ?? null;
  useFocusEffect(
    useCallback(() => {
      let active = true;
      if (vehicleId) {
        getCurrentKm(db, vehicleId).then((value) => {
          if (active) setKm(value);
        });
      } else {
        setKm(null);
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
        <Card>
          <AppText variant="subtitle">Nessun veicolo attivo</AppText>
          <AppText color={palette.textSecondary}>
            {vehicles.length > 0
              ? 'Tutti i tuoi veicoli sono archiviati. Puoi ripristinarne uno o aggiungerne uno nuovo.'
              : 'Aggiungi un veicolo per iniziare.'}
          </AppText>
          <Button label="Aggiungi un veicolo" icon="add" onPress={() => router.push('/veicoli/nuovo')} />
          {vehicles.length > 0 ? (
            <Button label="Gestisci veicoli" variant="secondary" onPress={() => router.push('/veicoli')} />
          ) : null}
        </Card>
      </Screen>
    );
  }

  const template = findTemplate(selectedVehicle.templateKey);
  const others = activeVehicles.filter((v) => v.id !== selectedVehicle.id);

  return (
    <Screen>
      <Card>
        <AppText variant="title">{selectedVehicle.name}</AppText>
        <AppText color={palette.textSecondary}>{vehicleDescription(selectedVehicle)}</AppText>
        <View style={styles.badges}>
          {selectedVehicle.plate ? <Badge text={selectedVehicle.plate} /> : null}
          <Badge text={FUEL_LABELS[selectedVehicle.fuelType]} />
        </View>
        <View style={styles.km}>
          <Icon name="speed" size={28} color={palette.primary} />
          <View>
            <AppText variant="big">{km ? formatKm(km.km) : '—'}</AppText>
            {km ? <AppText variant="caption">{`Ultimo dato del ${formatDate(km.date)}`}</AppText> : null}
          </View>
        </View>
        <Button label="Intervento" icon="add" onPress={() => router.push('/intervento/nuovo')} />
        <Button
          label="Modifica veicolo"
          icon="edit"
          variant="secondary"
          onPress={() => router.push({ pathname: '/veicoli/[id]', params: { id: selectedVehicle.id } })}
        />
      </Card>

      <Card>
        <View style={styles.cardTitle}>
          <Icon name="event" color={palette.textSecondary} />
          <AppText variant="subtitle">Prossime scadenze</AppText>
        </View>
        <AppText color={palette.textSecondary}>
          Arriveranno con la fase 3: piani di manutenzione, revisione, bollo e assicurazione.
        </AppText>
        {template ? (
          <AppText variant="caption">
            {`Modello scelto: ${template.label}. I suoi ${template.plans.length} piani di manutenzione verranno creati nella fase 3.`}
          </AppText>
        ) : null}
      </Card>

      {others.length > 0 ? (
        <View>
          <SectionTitle>Altri veicoli</SectionTitle>
          {others.map((v) => (
            <ListRow
              key={v.id}
              icon="directions_car"
              title={v.name}
              subtitle={[vehicleDescription(v), v.plate].filter(Boolean).join(' · ')}
              right={v.currentKm !== null ? formatKm(v.currentKm) : undefined}
              onPress={() => selectVehicle(v.id)}
            />
          ))}
        </View>
      ) : null}
    </Screen>
  );
}

function Badge({ text }: { text: string }) {
  const palette = usePalette();
  return (
    <View style={[styles.badge, { backgroundColor: palette.surfaceAlt }]}>
      <AppText variant="label">{text}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  badge: { paddingHorizontal: SPACING.md, paddingVertical: SPACING.xs, borderRadius: RADIUS.pill },
  km: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md, marginVertical: SPACING.sm },
  cardTitle: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
});
