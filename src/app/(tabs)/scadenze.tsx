/**
 * Scheda Scadenze (SPEC.md §6.2, S5): due sezioni, Manutenzione e Amministrative.
 * Ordine: Scaduta → Probabilmente raggiunta → In arrivo → Da completare → OK; a parità, la data più vicina.
 * I piani disattivati sono in fondo, senza stato.
 * Dal widget "Prossime scadenze" (§9.7) arriva qui con "?apri=piano-<id>" o "?apri=scadenza-<id>":
 * il dettaglio si apre sopra questa scheda, così "Indietro" torna all'elenco.
 */
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { confirm, notify } from '@/components/confirm';
import { DueRow } from '@/components/due-row';
import { AppText, Button, Card, Icon, ListRow, Screen, SectionTitle } from '@/components/ui';
import { useDb } from '@/db/provider';
import { applyTemplateToVehicle } from '@/db/vehicles';
import { today } from '@/domain/clock';
import { describeInterval } from '@/domain/plan';
import { findTemplate } from '@/domain/templates';
import { useAppState, useCategoryInfo } from '@/state/app-state';
import { useVehicleDues } from '@/state/use-dues';
import { SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';
import { parseWidgetTarget } from '@/widget/link';

export default function DeadlinesScreen() {
  const db = useDb();
  const palette = usePalette();
  const { selectedVehicle, activeVehicles, refresh } = useAppState();
  const categoryOf = useCategoryInfo();
  const vehicleId = selectedVehicle?.id ?? null;
  const { dues, error } = useVehicleDues(vehicleId);
  const [creating, setCreating] = useState(false);
  const { apri } = useLocalSearchParams<{ apri?: string }>();

  useEffect(() => {
    const target = parseWidgetTarget(apri);
    if (!target) return;
    // Tolto subito, per non riaprire il dettaglio tornando su questa scheda.
    router.setParams({ apri: undefined });
    if (target.kind === 'piano') router.push({ pathname: '/piano/[id]', params: { id: target.id } });
    else router.push({ pathname: '/scadenza/[id]', params: { id: target.id } });
  }, [apri]);

  if (!selectedVehicle) {
    return (
      <Screen>
        <AppText>Nessun veicolo attivo: aggiungine uno dalla Home.</AppText>
      </Screen>
    );
  }
  if (error) {
    return (
      <Screen>
        <AppText variant="subtitle">Errore nel calcolare le scadenze</AppText>
        <AppText>{error}</AppText>
      </Screen>
    );
  }
  if (!dues) return <Screen>{null}</Screen>;

  const template = findTemplate(selectedVehicle.templateKey);
  const hasPlans = dues.plans.length + dues.inactivePlans.length > 0;
  const otherVehicles = activeVehicles.filter((v) => v.id !== selectedVehicle.id);

  const createFromTemplate = async () => {
    if (creating || !template) return;
    const ok = await confirm(
      'Creare piani e scadenze?',
      `Creo i ${template.plans.length} piani di manutenzione del modello "${template.label}" e le scadenze di assicurazione, bollo, revisione e serbatoio GPL. Poi ti chiedo quando sono stati fatti l'ultima volta.`,
      { confirmLabel: 'Crea' },
    );
    if (!ok) return;
    setCreating(true);
    try {
      await applyTemplateToVehicle(db, selectedVehicle.id, today());
      await refresh();
      router.push({ pathname: '/configura/[vehicleId]', params: { vehicleId: selectedVehicle.id } });
    } catch (e) {
      notify('Non riuscito', e instanceof Error ? e.message : String(e));
    } finally {
      setCreating(false);
    }
  };

  return (
    <Screen>
      {template && !hasPlans ? (
        <Card>
          <AppText variant="subtitle">Piani del modello</AppText>
          <AppText color={palette.textSecondary}>
            {`Questo veicolo usa il modello "${template.label}", ma non ha ancora i suoi piani di manutenzione.`}
          </AppText>
          <Button
            label={creating ? 'Creo…' : 'Crea piani e scadenze dal modello'}
            icon="playlist_add"
            onPress={createFromTemplate}
            disabled={creating}
          />
        </Card>
      ) : null}

      {dues.incompleteCount > 0 ? (
        <Card>
          <View style={styles.cardTitle}>
            <Icon name="edit_calendar" color={palette.muted} />
            <AppText variant="subtitle">{`Dati da completare (${dues.incompleteCount})`}</AppText>
          </View>
          <AppText color={palette.textSecondary}>
            Senza la data (e i km) dell&apos;ultima volta non posso calcolare quando scadono.
          </AppText>
          <Button
            label="Completa ora"
            icon="arrow_forward"
            onPress={() => router.push({ pathname: '/configura/[vehicleId]', params: { vehicleId: selectedVehicle.id } })}
          />
        </Card>
      ) : null}

      {dues.needsRate ? (
        <Card>
          <View style={styles.cardTitle}>
            <Icon name="speed" color={palette.warning} />
            <AppText variant="subtitle">Aggiorna i km</AppText>
          </View>
          <AppText color={palette.textSecondary}>
            Per stimare quando arriverai ai km di una scadenza servono due letture dei km distanti almeno 30 giorni.
          </AppText>
          <Button label="Aggiorna km" icon="speed" variant="secondary" onPress={() => router.push('/km')} />
        </Card>
      ) : null}

      <View>
        <SectionTitle>Manutenzione</SectionTitle>
        {dues.plans.length === 0 ? (
          <AppText color={palette.textSecondary} style={styles.empty}>
            Nessun piano attivo. Un piano ricorda un lavoro da ripetere, ad esempio il cambio dell&apos;olio ogni 15.000 km o 12 mesi.
          </AppText>
        ) : (
          dues.plans.map((due) => <DueRow key={due.id} due={due} today={dues.today} />)
        )}
        <View style={styles.actions}>
          <View style={styles.flex}>
            <Button label="Piano" icon="add" variant="secondary" onPress={() => router.push('/piano/nuovo')} />
          </View>
          {otherVehicles.length > 0 ? (
            <View style={styles.flex}>
              <Button label="Copia piani" icon="content_copy" variant="secondary" onPress={() => router.push('/piano/copia')} />
            </View>
          ) : null}
        </View>
      </View>

      <View>
        <SectionTitle>Amministrative</SectionTitle>
        {dues.deadlines.length === 0 ? (
          <AppText color={palette.textSecondary} style={styles.empty}>
            Nessuna scadenza. Aggiungi assicurazione, bollo, revisione…
          </AppText>
        ) : (
          dues.deadlines.map((due) => <DueRow key={due.id} due={due} today={dues.today} />)
        )}
        <View style={styles.actions}>
          <View style={styles.flex}>
            <Button label="Scadenza" icon="add" variant="secondary" onPress={() => router.push('/scadenza/nuova')} />
          </View>
        </View>
      </View>

      {dues.inactivePlans.length > 0 ? (
        <View>
          <SectionTitle>Piani disattivati</SectionTitle>
          {dues.inactivePlans.map((plan) => (
            <ListRow
              key={plan.id}
              icon={categoryOf(plan.category).icon}
              title={plan.name}
              subtitle={`${describeInterval(plan)} · disattivato`}
              onPress={() => router.push({ pathname: '/piano/[id]', params: { id: plan.id } })}
            />
          ))}
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  cardTitle: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  actions: { flexDirection: 'row', gap: SPACING.sm, marginTop: SPACING.md },
  flex: { flex: 1 },
  empty: { paddingVertical: SPACING.sm },
});
