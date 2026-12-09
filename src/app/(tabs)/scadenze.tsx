/**
 * Scheda Scadenze (SPEC.md §6.2, S5). Dalla v1.1 (P43, scelte dell'utente del 09/12/2026):
 * - in cima, se servono, una striscia sottile "Aggiorna i km per stimare meglio";
 * - le voci divise per urgenza, manutenzioni e amministrative insieme: "Da fare ora" (scadute e
 *   probabilmente raggiunte), "Prossimamente" (in arrivo), "Tutto a posto"; sezioni vuote nascoste;
 * - righe compatte con il pallino dello stato (components/due-row.tsx, DueLine);
 * - il tagliando è una riga sola che apre la sua pagina (app/tagliando/[vehicleId].tsx);
 * - le voci senza data raccolte in fondo in una riga sola ("12 manutenzioni senza data · Completa").
 * Dal widget e dalla Home arriva con "?apri=piano-<id>", "?apri=scadenza-<id>" o
 * "?apri=tagliando-<id>": la pagina si apre sopra questa scheda, così "Indietro" torna all'elenco.
 */
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { confirm, notify } from '@/components/confirm';
import { DueLine, openDue } from '@/components/due-row';
import { AppText, Button, Card, Icon, ListRow, Screen, SectionTitle } from '@/components/ui';
import { dueSections, undatedText, type NextDue } from '@/db/dues';
import { useDb } from '@/db/provider';
import { markTagliandoReviewed } from '@/db/tagliando';
import { addStandardPlansToVehicle } from '@/db/vehicles';
import { today } from '@/domain/clock';
import { describeInterval } from '@/domain/plan';
import { basePlans } from '@/domain/standard-plans';
import { FUEL_LABELS } from '@/domain/vehicle';
import { useAppState, useCategoryInfo } from '@/state/app-state';
import { useVehicleDues } from '@/state/use-dues';
import { RADIUS, SPACING } from '@/theme/colors';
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
    if (!target || !vehicleId) return;
    // Tolto subito, per non riaprire la pagina tornando su questa scheda.
    router.setParams({ apri: undefined });
    if (target.kind === 'tagliando') router.push({ pathname: '/tagliando/[vehicleId]', params: { vehicleId } });
    else if (target.kind === 'piano') router.push({ pathname: '/piano/[id]', params: { id: target.id } });
    else router.push({ pathname: '/scadenza/[id]', params: { id: target.id } });
  }, [apri, vehicleId]);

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

  const hasPlans = dues.plans.length + dues.inactivePlans.length > 0;
  const otherVehicles = activeVehicles.filter((v) => v.id !== selectedVehicle.id);
  const proposed = basePlans(selectedVehicle.fuelType, selectedVehicle);
  const fuelLabel = FUEL_LABELS[selectedVehicle.fuelType].toLowerCase();
  const sections = dueSections(dues.grouped);
  const undated = undatedText(dues.undated);
  const nothing = sections.now.length + sections.soon.length + sections.ok.length === 0;

  const createProposed = async () => {
    if (creating || proposed.length === 0) return;
    const ok = await confirm(
      'Creare le manutenzioni proposte?',
      `Creo le ${proposed.length} manutenzioni di base per un'auto ${fuelLabel} (${proposed.map((p) => p.name).join(', ')}) ` +
        "e le scadenze che mancano. Poi ti chiedo quando sono state fatte l'ultima volta. Le altre le aggiungi con «+ Manutenzione».",
      { confirmLabel: 'Crea' },
    );
    if (!ok) return;
    setCreating(true);
    try {
      await addStandardPlansToVehicle(
        db,
        selectedVehicle.id,
        proposed.map((p) => p.key),
        today(),
      );
      // Manutenzioni proposte: già "a posto", "Sistema il tagliando" non serve.
      await markTagliandoReviewed(db, selectedVehicle.id);
      await refresh();
      router.push({ pathname: '/configura/[vehicleId]', params: { vehicleId: selectedVehicle.id } });
    } catch (e) {
      notify('Non riuscito', e instanceof Error ? e.message : String(e));
    } finally {
      setCreating(false);
    }
  };

  const section = (title: string, items: NextDue[]) =>
    items.length === 0 ? null : (
      <View>
        <SectionTitle>{title}</SectionTitle>
        {items.map((due) => (
          <DueLine key={`${due.kind}-${due.id}`} due={due} today={dues.today} onPress={() => openDue(due, selectedVehicle.id)} />
        ))}
      </View>
    );

  return (
    <Screen>
      {dues.needsRate ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/km')}
          style={[styles.strip, { backgroundColor: palette.surfaceAlt, borderColor: palette.warning }]}>
          <Icon name="speed" size={20} color={palette.warning} />
          <AppText style={styles.flex}>Aggiorna i km per stimare meglio</AppText>
          <Icon name="chevron_right" color={palette.textSecondary} />
        </Pressable>
      ) : null}

      {!hasPlans && proposed.length > 0 ? (
        <Card>
          <AppText variant="subtitle">Manutenzioni proposte</AppText>
          <AppText color={palette.textSecondary}>
            {`Questo veicolo non ha ancora manutenzioni. Posso creare quelle di base per un'auto ${fuelLabel}: il tagliando, i lavori che si fanno ogni volta e, se c'è, la cinghia.`}
          </AppText>
          <Button
            label={creating ? 'Creo…' : 'Crea le manutenzioni proposte'}
            icon="playlist_add"
            onPress={createProposed}
            disabled={creating}
          />
        </Card>
      ) : null}

      {section('Da fare ora', sections.now)}
      {section('Prossimamente', sections.soon)}
      {section('Tutto a posto', sections.ok)}
      {nothing && !undated ? (
        <AppText color={palette.textSecondary}>
          Nessuna scadenza. Aggiungi una manutenzione (per esempio il cambio dell&apos;olio ogni 15.000 km) o una scadenza come
          assicurazione, bollo e revisione.
        </AppText>
      ) : null}

      {sections.undatedTagliando || undated ? (
        <Card style={{ gap: SPACING.xs }}>
          {sections.undatedTagliando ? (
            <DueLine
              due={sections.undatedTagliando}
              today={dues.today}
              onPress={() => router.push({ pathname: '/tagliando/[vehicleId]', params: { vehicleId: selectedVehicle.id } })}
            />
          ) : null}
          {undated ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${undated}: completa`}
              onPress={() => router.push({ pathname: '/configura/[vehicleId]', params: { vehicleId: selectedVehicle.id } })}
              style={styles.undated}>
              <View style={[styles.question, { backgroundColor: palette.surfaceAlt }]}>
                <Icon name="question_mark" size={18} color={palette.muted} />
              </View>
              <View style={styles.flex}>
                <AppText style={styles.bold}>{undated}</AppText>
                <AppText variant="caption">Dimmi quando le hai fatte l&apos;ultima volta</AppText>
              </View>
              <AppText color={palette.primary} style={styles.bold}>
                Completa
              </AppText>
              <Icon name="chevron_right" color={palette.primary} />
            </Pressable>
          ) : null}
        </Card>
      ) : null}

      <View style={styles.actions}>
        <View style={styles.flex}>
          <Button label="Manutenzione" icon="add" variant="secondary" onPress={() => router.push('/piano/aggiungi')} />
        </View>
        <View style={styles.flex}>
          <Button label="Scadenza" icon="add" variant="secondary" onPress={() => router.push('/scadenza/nuova')} />
        </View>
      </View>
      {otherVehicles.length > 0 ? (
        <Button
          label="Copia manutenzioni da un'altra auto"
          icon="content_copy"
          variant="ghost"
          onPress={() => router.push('/piano/copia')}
        />
      ) : null}

      {dues.inactivePlans.length > 0 ? (
        <View>
          <SectionTitle>Manutenzioni disattivate</SectionTitle>
          {dues.inactivePlans.map((plan) => (
            <ListRow
              key={plan.id}
              icon={categoryOf(plan.category).icon}
              title={plan.name}
              subtitle={`${describeInterval(plan)} · disattivata`}
              onPress={() => router.push({ pathname: '/piano/[id]', params: { id: plan.id } })}
            />
          ))}
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  strip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    borderWidth: 1,
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
  },
  undated: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md, minHeight: 48 },
  question: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  bold: { fontWeight: '600' },
  actions: { flexDirection: 'row', gap: SPACING.sm },
  flex: { flex: 1 },
});
