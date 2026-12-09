/**
 * "Sistema il tagliando" (v1.1, SPEC.md §5.7; scelta dell'utente del 09/12/2026): una volta sola
 * per auto, le modifiche proposte ai piani già presenti, tutte spuntate, da controllare prima di
 * applicarle. Le regole sono in domain/tagliando.ts (proposeTagliandoFixes).
 * "Non ora" e "Applica" segnano la proposta come vista: non ricompare da sola, ma resta in fondo
 * alla tendina del tagliando finché ci sono modifiche da fare.
 */
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { notify, toast } from '@/components/confirm';
import { AppText, Button, Card, CheckRow, Screen } from '@/components/ui';
import { applyTagliandoFixes } from '@/db/plans';
import { useDb } from '@/db/provider';
import { loadTagliandoFixes, markTagliandoReviewed } from '@/db/tagliando';
import { getVehicle } from '@/db/vehicles';
import { describeInterval } from '@/domain/plan';
import { SERVICE_SLOT_LABELS } from '@/domain/standard-plans';
import type { TagliandoFixes } from '@/domain/tagliando';
import { useAppState } from '@/state/app-state';
import { SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

export default function FixTagliandoScreen() {
  const { vehicleId } = useLocalSearchParams<{ vehicleId: string }>();
  const db = useDb();
  const palette = usePalette();
  const { refresh } = useAppState();
  const [loaded, setLoaded] = useState<{ name: string; fixes: TagliandoFixes } | null>(null);
  const [excluded, setExcluded] = useState<readonly string[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      const vehicle = await getVehicle(db, vehicleId);
      if (!vehicle) return;
      const fixes = await loadTagliandoFixes(db, vehicle);
      if (active) setLoaded({ name: vehicle.name, fixes });
    })();
    return () => {
      active = false;
    };
  }, [db, vehicleId]);

  if (!loaded) return <Screen>{null}</Screen>;
  const { changes, additions } = loaded.fixes;
  const toggle = (key: string) =>
    setExcluded((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  const chosenChanges = changes.filter((c) => !excluded.includes(`c-${c.planId}`));
  const chosenAdditions = additions.filter((a) => !excluded.includes(`a-${a.key}`));
  const count = chosenChanges.length + chosenAdditions.length;

  const postpone = async () => {
    await markTagliandoReviewed(db, vehicleId);
    await refresh();
    router.back();
  };

  const apply = async () => {
    if (saving || count === 0) return;
    setSaving(true);
    try {
      const added = await applyTagliandoFixes(db, vehicleId, chosenChanges, chosenAdditions);
      await markTagliandoReviewed(db, vehicleId);
      await refresh();
      if (added > 0) {
        // I piani aggiunti non hanno l'ultima volta: si chiede subito, come per i piani proposti.
        router.replace({ pathname: '/configura/[vehicleId]', params: { vehicleId } });
      } else {
        toast('Tagliando sistemato');
        router.back();
      }
    } catch (e) {
      notify('Non riuscito', e instanceof Error ? e.message : String(e));
      setSaving(false);
    }
  };

  if (changes.length + additions.length === 0) {
    return (
      <Screen>
        <AppText>{`Il tagliando di "${loaded.name}" è già a posto: nessuna modifica da proporre.`}</AppText>
        <Button label="Indietro" icon="arrow_back" variant="secondary" onPress={() => router.back()} />
      </Screen>
    );
  }

  return (
    <Screen>
      <AppText>
        {`Modifiche proposte per il tagliando di "${loaded.name}". Togli la spunta a quelle che non vuoi. ` +
          'I valori sono indicativi: confrontali con il libretto o con la tua officina. Potrai sempre cambiarli in ogni manutenzione.'}
      </AppText>

      {changes.length > 0 ? (
        <Card style={styles.card}>
          <AppText variant="subtitle">{`Manutenzioni da cambiare (${changes.length})`}</AppText>
          {changes.map((c) => {
            const slotText =
              c.from.slot === c.to.slot ? SERVICE_SLOT_LABELS[c.to.slot] : `${SERVICE_SLOT_LABELS[c.from.slot]} → ${SERVICE_SLOT_LABELS[c.to.slot]}`;
            const fromInterval = describeInterval(c.from);
            const toInterval = describeInterval(c.to);
            const intervalText = fromInterval === toInterval ? toInterval : `${fromInterval} → ${toInterval}`;
            return (
              <CheckRow
                key={c.planId}
                label={c.name}
                subtitle={`${slotText}\n${intervalText}`}
                checked={!excluded.includes(`c-${c.planId}`)}
                onToggle={() => toggle(`c-${c.planId}`)}
              />
            );
          })}
        </Card>
      ) : null}

      {additions.length > 0 ? (
        <Card style={styles.card}>
          <AppText variant="subtitle">{`Manutenzioni da aggiungere al tagliando (${additions.length})`}</AppText>
          <AppText variant="caption">Dopo ti chiedo quando sono stati fatti l&apos;ultima volta (se non lo sai, va bene lo stesso).</AppText>
          {additions.map((a) => (
            <CheckRow
              key={a.key}
              label={a.name}
              subtitle={`${SERVICE_SLOT_LABELS[a.slot]} · ${describeInterval(a)}`}
              checked={!excluded.includes(`a-${a.key}`)}
              onToggle={() => toggle(`a-${a.key}`)}
            />
          ))}
        </Card>
      ) : null}

      <AppText variant="caption" color={palette.textSecondary}>
        Con &quot;Non ora&quot; questa pagina non compare più da sola: la ritrovi in fondo alla pagina del Tagliando, nelle Scadenze.
      </AppText>
      <View style={styles.actions}>
        <View style={styles.flex}>
          <Button label="Non ora" variant="secondary" onPress={postpone} disabled={saving} />
        </View>
        <View style={styles.flex}>
          <Button
            label={saving ? 'Applico…' : count === 0 ? 'Applica' : `Applica (${count})`}
            icon="check"
            onPress={apply}
            disabled={saving || count === 0}
          />
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { gap: SPACING.xs },
  actions: { flexDirection: 'row', gap: SPACING.sm },
  flex: { flex: 1 },
});
