/**
 * Scheda tecnica (SPEC P124, scelte dell'utente del 29/12/2026): si apre con la «i» accanto al nome
 * dell'auto, in Home. Mostra solo quello che è stato scritto; la matita in alto apre le caselle.
 */
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { notify } from '@/components/confirm';
import { EditInHeader } from '@/components/header-buttons';
import { AppText, Button, Card, Screen } from '@/components/ui';
import { useDb } from '@/db/provider';
import { getVehicle, getVehicleSpecs } from '@/db/vehicles';
import type { Vehicle } from '@/domain/vehicle';
import { filledGroups, SPEC_GROUPS, specLines, type VehicleSpecs } from '@/domain/vehicle-specs';
import { useAppState } from '@/state/app-state';
import { SPACING } from '@/theme/colors';

export default function SpecsScreen() {
  const { vehicleId } = useLocalSearchParams<{ vehicleId: string }>();
  const db = useDb();
  const { dataVersion } = useAppState();
  const [loaded, setLoaded] = useState<{ vehicle: Vehicle | null; specs: VehicleSpecs } | null>(null);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      Promise.all([getVehicle(db, vehicleId), getVehicleSpecs(db, vehicleId)])
        .then(([vehicle, specs]) => {
          if (active) setLoaded({ vehicle, specs });
        })
        .catch((e) => notify('Operazione non riuscita', e instanceof Error ? e.message : String(e)));
      return () => {
        active = false;
      };
      // dataVersion: ricarica dopo ogni modifica ai dati
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [db, vehicleId, dataVersion]),
  );

  if (!loaded) return <Screen>{null}</Screen>;
  const { vehicle, specs } = loaded;
  if (!vehicle) {
    return (
      <Screen>
        <AppText>Quest&apos;auto non esiste più.</AppText>
      </Screen>
    );
  }

  const edit = { pathname: '/scheda/modifica', params: { vehicleId } } as const;
  const groups = filledGroups(specs);

  if (groups.length === 0) {
    return (
      <Screen>
        <AppText>{`Auto: ${vehicle.name}`}</AppText>
        <Card style={{ gap: SPACING.md }}>
          <AppText variant="subtitle">I dati da dire in officina</AppText>
          <AppText>
            Qui tieni quello che ti chiedono il gommista e il ricambista: gomme, olio, batteria, lampadine e spazzole. Scrivi solo quello che sai.
          </AppText>
          <Button label="Compila la scheda" icon="edit" onPress={() => router.push(edit)} />
        </Card>
      </Screen>
    );
  }

  return (
    <Screen>
      <EditInHeader href={edit} />
      <AppText>{`Auto: ${vehicle.name}`}</AppText>
      {SPEC_GROUPS.filter((g) => groups.includes(g.key)).map((g) => (
        <Card key={g.key}>
          <AppText variant="subtitle">{g.title}</AppText>
          {g.key === 'note' ? (
            <AppText>{specs.notes}</AppText>
          ) : (
            specLines(specs, g.key).map((line) => (
              <View key={line.label} style={styles.row}>
                <AppText variant="label" style={styles.label}>
                  {line.label}
                </AppText>
                <AppText style={styles.value}>{line.value}</AppText>
              </View>
            ))
          )}
        </Card>
      ))}
      <Button
        label="Condividi"
        icon="share"
        variant="secondary"
        onPress={() => router.push({ pathname: '/scheda/condividi', params: { vehicleId } })}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: SPACING.md },
  label: { flexShrink: 1 },
  value: { flex: 1, textAlign: 'right' },
});
