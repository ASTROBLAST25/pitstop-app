/**
 * Copia piani da un altro veicolo (SPEC.md §6.2, S5): si sceglie il veicolo e i piani;
 * le copie non hanno l'ultima esecuzione (sono "da completare").
 */
import { router } from 'expo-router';
import { useEffect, useState } from 'react';

import { notify } from '@/components/confirm';
import { AppText, Button, Card, CheckRow, ListRow, Screen } from '@/components/ui';
import { copyPlans, listPlans, type PlanWithLastService } from '@/db/plans';
import { useDb } from '@/db/provider';
import { describeInterval } from '@/domain/plan';
import { useAppState } from '@/state/app-state';
import type { VehicleWithKm } from '@/db/vehicles';

interface Source {
  vehicle: VehicleWithKm;
  plans: PlanWithLastService[];
}

export default function CopyPlansScreen() {
  const db = useDb();
  const { selectedVehicle, vehicles, refresh } = useAppState();
  const [sources, setSources] = useState<Source[] | null>(null);
  const [sourceId, setSourceId] = useState<string | null>(null);
  const [excluded, setExcluded] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const targetId = selectedVehicle?.id ?? null;
  useEffect(() => {
    let active = true;
    (async () => {
      const others = vehicles.filter((v) => v.id !== targetId);
      const list: Source[] = [];
      for (const vehicle of others) {
        const plans = await listPlans(db, vehicle.id);
        if (plans.length > 0) list.push({ vehicle, plans });
      }
      if (active) setSources(list);
    })();
    return () => {
      active = false;
    };
  }, [db, vehicles, targetId]);

  if (!selectedVehicle) {
    return (
      <Screen>
        <AppText>Nessun veicolo attivo.</AppText>
      </Screen>
    );
  }
  if (sources === null) return <Screen>{null}</Screen>;

  const source = sources.find((s) => s.vehicle.id === sourceId) ?? null;

  if (!source) {
    return (
      <Screen>
        <AppText>{`Da quale veicolo vuoi copiare le manutenzioni in "${selectedVehicle.name}"?`}</AppText>
        {sources.length === 0 ? (
          <AppText variant="caption">Nessun altro veicolo ha manutenzioni.</AppText>
        ) : (
          sources.map((s) => (
            <ListRow
              key={s.vehicle.id}
              icon="directions_car"
              title={s.vehicle.name}
              subtitle={`${s.plans.length} ${s.plans.length === 1 ? 'manutenzione' : 'manutenzioni'}${s.vehicle.archived ? ' · archiviato' : ''}`}
              onPress={() => {
                setSourceId(s.vehicle.id);
                setExcluded([]);
              }}
            />
          ))
        )}
      </Screen>
    );
  }

  const chosen = source.plans.filter((p) => !excluded.includes(p.id));

  const copy = async () => {
    if (saving || chosen.length === 0) return;
    setSaving(true);
    try {
      const count = await copyPlans(
        db,
        source.vehicle.id,
        selectedVehicle.id,
        chosen.map((p) => p.id),
      );
      await refresh();
      notify(
        'Manutenzioni copiate',
        `${count} ${count === 1 ? 'manutenzione copiata' : 'manutenzioni copiate'}. Ora indica quando sono state fatte l'ultima volta (tocca "Completa" in fondo alla scheda Scadenze).`,
        'success',
      );
      router.back();
    } catch (e) {
      notify('Copia non riuscita', e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen>
      <AppText>{`Manutenzioni di "${source.vehicle.name}" da copiare in "${selectedVehicle.name}":`}</AppText>
      <Card>
        {source.plans.map((p) => (
          <CheckRow
            key={p.id}
            label={p.name}
            subtitle={describeInterval(p)}
            checked={!excluded.includes(p.id)}
            onToggle={() => setExcluded((prev) => (prev.includes(p.id) ? prev.filter((x) => x !== p.id) : [...prev, p.id]))}
          />
        ))}
      </Card>
      <AppText variant="caption">Le copie non hanno la data dell&apos;ultima esecuzione: restano da completare.</AppText>
      <Button
        label={saving ? 'Copio…' : `Copia ${chosen.length} ${chosen.length === 1 ? 'manutenzione' : 'manutenzioni'}`}
        icon="content_copy"
        onPress={copy}
        disabled={saving || chosen.length === 0}
      />
      <Button label="Scegli un altro veicolo" variant="ghost" onPress={() => setSourceId(null)} />
    </Screen>
  );
}
