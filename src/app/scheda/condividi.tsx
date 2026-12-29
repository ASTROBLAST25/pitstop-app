/**
 * Condividere la scheda tecnica (SPEC P124): si spunta cosa mandare e parte come testo. All'inizio le
 * spunte sono vuote (scelta dell'utente): al gommista servono le gomme, al ricambista altro.
 */
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Share } from 'react-native';

import { notify } from '@/components/confirm';
import { AppText, Button, Card, CheckRow, Screen } from '@/components/ui';
import { useDb } from '@/db/provider';
import { getVehicle, getVehicleSpecs } from '@/db/vehicles';
import type { Vehicle } from '@/domain/vehicle';
import {
  filledGroups,
  SPEC_GROUPS,
  specGroupSummary,
  specsMessage,
  type SpecGroup,
  type VehicleSpecs,
} from '@/domain/vehicle-specs';

export default function ShareSpecsScreen() {
  const { vehicleId } = useLocalSearchParams<{ vehicleId: string }>();
  const db = useDb();
  const [loaded, setLoaded] = useState<{ vehicle: Vehicle; specs: VehicleSpecs } | null>(null);
  const [chosen, setChosen] = useState<ReadonlySet<SpecGroup>>(new Set());

  useEffect(() => {
    let active = true;
    Promise.all([getVehicle(db, vehicleId), getVehicleSpecs(db, vehicleId)])
      .then(([vehicle, specs]) => {
        if (active && vehicle) setLoaded({ vehicle, specs });
      })
      .catch((e) => notify('Operazione non riuscita', e instanceof Error ? e.message : String(e)));
    return () => {
      active = false;
    };
  }, [db, vehicleId]);

  if (!loaded) return <Screen>{null}</Screen>;
  const { vehicle, specs } = loaded;
  const groups = filledGroups(specs);
  const all = groups.every((g) => chosen.has(g));

  const toggle = (group: SpecGroup) =>
    setChosen((prev) => {
      const next = new Set(prev);
      if (!next.delete(group)) next.add(group);
      return next;
    });

  const share = async () => {
    try {
      await Share.share({ message: specsMessage(vehicle, specs, chosen) });
    } catch (e) {
      notify('Condivisione non riuscita', e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <Screen>
      <Card>
        <AppText variant="subtitle">Cosa vuoi mandare?</AppText>
        {SPEC_GROUPS.filter((g) => groups.includes(g.key)).map((g) => (
          <CheckRow
            key={g.key}
            label={g.title}
            subtitle={specGroupSummary(specs, g.key)}
            checked={chosen.has(g.key)}
            onToggle={() => toggle(g.key)}
          />
        ))}
        {groups.length > 1 ? (
          <Button
            label={all ? 'Togli tutto' : 'Seleziona tutto'}
            variant="ghost"
            onPress={() => setChosen(new Set(all ? [] : groups))}
          />
        ) : null}
      </Card>
      <AppText variant="caption">Il messaggio comincia con marca, modello e anno. La targa non c&apos;è.</AppText>
      <Button label="Condividi" icon="share" onPress={share} disabled={chosen.size === 0} />
    </Screen>
  );
}
