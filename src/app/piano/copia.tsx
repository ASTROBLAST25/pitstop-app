/**
 * Copia piani da un altro veicolo (SPEC.md §6.2, S5): si sceglie il veicolo e i piani;
 * le copie non hanno l'ultima esecuzione (sono "da completare"). Non si propongono quelle che
 * l'auto ha già né quelle che non servono alla sua alimentazione (21/12/2026).
 */
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';

import { notify } from '@/components/confirm';
import { AppText, Button, Card, CheckRow, ListRow, Screen } from '@/components/ui';
import { copyPlans, listPlans, type PlanWithLastService } from '@/db/plans';
import { useDb } from '@/db/provider';
import { formatKm } from '@/domain/format';
import { describeInterval } from '@/domain/plan';
import { splitCopyablePlans, type CopySplit } from '@/domain/standard-plans';
import { vehicleDescription } from '@/domain/vehicle';
import { useAppState } from '@/state/app-state';
import type { VehicleWithKm } from '@/db/vehicles';

interface Source {
  vehicle: VehicleWithKm;
  /** Le sue scadenze divise in: da copiare, già presenti, non adatte all'alimentazione (21/12/2026). */
  split: CopySplit<PlanWithLastService>;
}

function countLabel(n: number): string {
  return `${n} ${n === 1 ? 'scadenza' : 'scadenze'}`;
}

/** Perché alcune scadenze non si vedono nell'elenco. */
function skippedNote(split: CopySplit<PlanWithLastService>): string | null {
  const parts: string[] = [];
  if (split.alreadyThere > 0) parts.push(`${countLabel(split.alreadyThere)} ${split.alreadyThere === 1 ? "c'è già" : 'ci sono già'}`);
  if (split.notForFuel > 0) parts.push(`${countLabel(split.notForFuel)} non ${split.notForFuel === 1 ? 'serve' : 'servono'} a quest'auto (alimentazione diversa)`);
  return parts.length > 0 ? `Non mostrate: ${parts.join(', ')}.` : null;
}

export default function CopyPlansScreen() {
  const db = useDb();
  const { selectedVehicle, vehicles, refresh } = useAppState();
  const [sources, setSources] = useState<Source[] | null>(null);
  const [sourceId, setSourceId] = useState<string | null>(null);
  const [excluded, setExcluded] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  // `saving` cambia solo al prossimo disegno: due tocchi ravvicinati passerebbero entrambi.
  const locked = useRef(false);

  const targetId = selectedVehicle?.id ?? null;
  useEffect(() => {
    let active = true;
    (async () => {
      const others = vehicles.filter((v) => v.id !== targetId);
      const target = targetId ? await listPlans(db, targetId) : [];
      const fuel = vehicles.find((v) => v.id === targetId)?.fuelType ?? null;
      const list: Source[] = [];
      for (const vehicle of others) {
        const plans = await listPlans(db, vehicle.id);
        if (plans.length > 0) list.push({ vehicle, split: splitCopyablePlans(plans, target, fuel) });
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
        <AppText>Nessuna auto attiva.</AppText>
      </Screen>
    );
  }
  if (sources === null) return <Screen>{null}</Screen>;

  const source = sources.find((s) => s.vehicle.id === sourceId) ?? null;

  if (!source) {
    return (
      <Screen>
        <AppText>{`Da quale auto vuoi copiare le scadenze a km o a tempo in «${selectedVehicle.name}»?`}</AppText>
        {sources.length === 0 ? (
          <AppText variant="caption">Nessun&apos;altra auto ha scadenze a km o a tempo.</AppText>
        ) : (
          sources.map((s) => (
            <ListRow
              key={s.vehicle.id}
              icon="directions_car"
              title={s.vehicle.name}
              // Descrizione, targa e km come nel selettore dei veicoli: due auto con lo stesso nome si distinguono.
              subtitle={[
                vehicleDescription(s.vehicle),
                s.vehicle.plate,
                s.vehicle.currentKm !== null ? formatKm(s.vehicle.currentKm) : null,
                s.split.copyable.length > 0 ? `${countLabel(s.split.copyable.length)} da copiare` : 'Niente da copiare',
                s.vehicle.archived ? 'archiviata' : null,
              ]
                .filter(Boolean)
                .join(' · ')}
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

  const copyable = source.split.copyable;
  const chosen = copyable.filter((p) => !excluded.includes(p.id));
  const note = skippedNote(source.split);

  const copy = async () => {
    if (locked.current) return;
    if (saving || chosen.length === 0) return;
    let written = false;
    locked.current = true;
    setSaving(true);
    try {
      const count = await copyPlans(
        db,
        source.vehicle.id,
        selectedVehicle.id,
        chosen.map((p) => p.id),
      );
      written = true;
      await refresh();
      notify(
        'Scadenze copiate',
        `${count} ${count === 1 ? 'scadenza copiata' : 'scadenze copiate'}. Ora indica quando sono state fatte l'ultima volta (tocca «Completa» in fondo alla scheda Scadenze).`,
        'success',
      );
      // Alle Scadenze, come dopo «Altro…» e una manutenzione nuova (prima si tornava a «Nuova scadenza»).
      router.dismissTo('/scadenze');
    } catch (e) {
      notify('Copia non riuscita', e instanceof Error ? e.message : String(e));
    } finally {
      // Scritto: resta spento finché la pagina non si chiude, o un altro tocco farebbe un doppione.
      if (!written) {
        locked.current = false;
        setSaving(false);
      }
    }
  };

  return (
    <Screen>
      {copyable.length === 0 ? (
        <>
          <AppText>{`«${selectedVehicle.name}» ha già tutte le scadenze di «${source.vehicle.name}» che le servono.`}</AppText>
          {note ? <AppText variant="caption">{note}</AppText> : null}
        </>
      ) : (
        <>
          <AppText>{`Scadenze di «${source.vehicle.name}» da copiare in «${selectedVehicle.name}»:`}</AppText>
          <Card>
            {copyable.map((p) => (
              <CheckRow
                key={p.id}
                label={p.name}
                subtitle={describeInterval(p)}
                checked={!excluded.includes(p.id)}
                onToggle={() => setExcluded((prev) => (prev.includes(p.id) ? prev.filter((x) => x !== p.id) : [...prev, p.id]))}
              />
            ))}
          </Card>
          {note ? <AppText variant="caption">{note}</AppText> : null}
          <AppText variant="caption">Le copie non hanno la data dell&apos;ultima volta: restano da completare.</AppText>
          <Button
            label={saving ? 'Copio…' : `Copia ${countLabel(chosen.length)}`}
            icon="content_copy"
            onPress={copy}
            disabled={saving || chosen.length === 0}
          />
        </>
      )}
      <Button label="Scegli un'altra auto" variant="ghost" onPress={() => setSourceId(null)} />
    </Screen>
  );
}
