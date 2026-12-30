/**
 * Scheda Scadenze (SPEC.md §6.2, S5). Dalla v1.1 rifatta da zero con l'utente (P49,
 * PROGETTO-SCADENZE-09-12-2026):
 * - in cima la striscia "Aggiorna i km per stimare meglio", solo se i km hanno più di 30 giorni;
 * - il riquadro «Prossima» (components/due-row.tsx, NextDueCard): la voce più urgente, con il pulsante
 *   giusto se è vicina; se ne sono scadute altre, sotto "e altre N scadute", che si apre;
 * - «Dopo» (prima «Poi»): tutte le altre, manutenzioni e scadenze insieme, per data, righe compatte con il pallino;
 * - il tagliando è una riga sola che apre la sua pagina (app/tagliando/[vehicleId].tsx);
 * - le voci senza data in fondo in una riga sola ("3 voci senza data · Completa"); il tagliando
 *   senza data resta anche in fondo a «Dopo», per aprire la sua pagina (P50).
 * - un'auto a GPL senza la scadenza del serbatoio: un riquadro in fondo propone di aggiungerla;
 * Dal widget arriva con "?apri=piano-<id>", "?apri=scadenza-<id>" o
 * "?apri=tagliando-<id>": la pagina si apre sopra la Home, così "Indietro" porta lì.
 */
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ADD_BUTTON_SPACE, AddButton, useAddButton } from '@/components/add-button';
import { confirm, notify } from '@/components/confirm';
import { DueLine, NextDueCard, openDue } from '@/components/due-row';
import { TourTarget } from '@/components/tour-target';
import { UndatedCard } from '@/components/undated-card';
import { AppText, Button, Card, Icon, ListRow, Screen, SectionTitle } from '@/components/ui';
import { dueLayout, undatedText } from '@/db/dues';
import { useDb } from '@/db/provider';
import { addStandardPlansToVehicle, dismissGplTankDeadline, lacksGplTankDeadline } from '@/db/vehicles';
import { today } from '@/domain/clock';
import { describeInterval } from '@/domain/plan';
import { basePlans } from '@/domain/standard-plans';
import { forCarText } from '@/domain/vehicle';
import { useAppState, useCategoryInfo } from '@/state/app-state';
import { useVehicleDues } from '@/state/use-dues';
import { planIcon } from '@/theme/accents';
import { RADIUS, SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';
import { parseWidgetTarget } from '@/widget/link';

export default function DeadlinesScreen() {
  const db = useDb();
  const palette = usePalette();
  const { selectedVehicle, refresh, dataVersion } = useAppState();
  const categoryOf = useCategoryInfo();
  const vehicleId = selectedVehicle?.id ?? null;
  const { dues, error } = useVehicleDues(vehicleId);
  const [creating, setCreating] = useState(false);
  // Blocco prima della conferma: due tocchi ravvicinati aprirebbero due finestre e creerebbero doppioni.
  const locked = useRef(false);
  const [overdueOpen, setOverdueOpen] = useState(false);
  const addButton = useAddButton(selectedVehicle?.id ?? null);
  const { apri } = useLocalSearchParams<{ apri?: string }>();
  // L'auto a GPL a cui manca la scadenza del serbatoio.
  const [noTankId, setNoTankId] = useState<string | null>(null);
  useFocusEffect(
    useCallback(() => {
      let active = true;
      if (vehicleId) {
        lacksGplTankDeadline(db, vehicleId).then(
          (lacks) => active && setNoTankId(lacks ? vehicleId : null),
          () => undefined,
        );
      }
      return () => {
        active = false;
      };
      // dataVersion: ricontrolla dopo ogni modifica ai dati
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [db, vehicleId, dataVersion]),
  );

  useEffect(() => {
    const target = parseWidgetTarget(apri);
    if (!target || !vehicleId) return;
    // Tolto subito, per non riaprire la pagina tornando su questa scheda.
    router.setParams({ apri: undefined });
    // Sotto il dettaglio va la Home, così "Indietro" porta lì (scelta dell'utente del 27/12/2026).
    router.navigate('/');
    if (target.kind === 'tagliando') router.push({ pathname: '/tagliando/[vehicleId]', params: { vehicleId } });
    else if (target.kind === 'piano') router.push({ pathname: '/piano/[id]', params: { id: target.id } });
    else router.push({ pathname: '/scadenza/[id]', params: { id: target.id } });
  }, [apri, vehicleId]);

  if (!selectedVehicle) {
    return (
      <Screen>
        <AppText>Nessuna auto attiva: aggiungine una dalla Home.</AppText>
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
  const proposed = basePlans(selectedVehicle.fuelType, selectedVehicle);
  const forCar = forCarText(selectedVehicle.fuelType);
  const { next, overdue, later } = dueLayout(dues.grouped);
  const undated = undatedText(dues.undated);
  const kmOld = dues.kmStale && dues.plans.some((p) => p.plan.intervalKm !== null);

  const createProposed = async () => {
    if (locked.current || proposed.length === 0) return;
    locked.current = true;
    const ok = await confirm(
      'Creare le scadenze proposte?',
      `Creo le ${proposed.length} scadenze di base per ${forCar} (${proposed.map((p) => p.name).join(', ')}). ` +
        "Aggiungo anche, se mancano, quelle con una data (come bollo e assicurazione). Poi ti chiedo quando hai fatto l'ultima volta i lavori. Le altre le aggiungi con il pulsante «+».",
      { confirmLabel: 'Crea' },
    );
    if (!ok) {
      locked.current = false;
      return;
    }
    setCreating(true);
    try {
      await addStandardPlansToVehicle(
        db,
        selectedVehicle.id,
        proposed.map((p) => p.key),
        today(),
      );
      await refresh();
      router.push({ pathname: '/configura/[vehicleId]', params: { vehicleId: selectedVehicle.id, da: 'scadenze' } });
    } catch (e) {
      notify('Operazione non riuscita', e instanceof Error ? e.message : String(e));
    } finally {
      locked.current = false;
      setCreating(false);
    }
  };

  return (
    <View style={styles.flex}>
      <Screen listProps={addButton.listProps} bottomSpace={ADD_BUTTON_SPACE}>
        {kmOld ? (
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
            <AppText variant="subtitle">Scadenze proposte</AppText>
            <AppText color={palette.textSecondary}>
              {`Quest'auto non ha ancora scadenze. Posso creare quelle di base per ${forCar}: il tagliando, i lavori di ogni tagliando e, se c'è, la cinghia.`}
            </AppText>
            <Button
              label={creating ? 'Creo…' : 'Crea le scadenze proposte'}
              icon="playlist_add"
              onPress={createProposed}
              disabled={creating}
            />
          </Card>
        ) : null}

        {next ? (
          <View>
            {/* Il titolo più staccato dal riquadro sotto (scelta dell'utente del 13/12/2026). */}
            <SectionTitle style={styles.nextTitle}>Prossima</SectionTitle>
            <TourTarget name="prossima">
              <NextDueCard due={next} today={dues.today} vehicleId={selectedVehicle.id} hasUndated={undated !== null}>
                {overdue.length > 0 ? (
                  <View>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityState={{ expanded: overdueOpen }}
                      onPress={() => setOverdueOpen((o) => !o)}
                      style={styles.more}>
                      <AppText color={palette.danger} style={[styles.bold, styles.flex]}>
                        {overdue.length === 1 ? "e un'altra scaduta" : `e altre ${overdue.length} scadute`}
                      </AppText>
                      <Icon name={overdueOpen ? 'expand_less' : 'expand_more'} color={palette.danger} />
                    </Pressable>
                    {overdueOpen
                      ? overdue.map((due) => (
                          <DueLine
                            key={`${due.kind}-${due.id}`}
                            due={due}
                            today={dues.today}
                            onPress={() => openDue(due, selectedVehicle.id)}
                          />
                        ))
                      : null}
                  </View>
                ) : null}
              </NextDueCard>
            </TourTarget>
          </View>
        ) : null}

        {later.length > 0 ? (
          <View>
            <SectionTitle>Dopo</SectionTitle>
            {later.map((due) => (
              <DueLine key={`${due.kind}-${due.id}`} due={due} today={dues.today} onPress={() => openDue(due, selectedVehicle.id)} />
            ))}
          </View>
        ) : null}

        {!next && !undated ? (
          <AppText color={palette.textSecondary}>
            Nessuna scadenza. Tocca + per aggiungerne una: a km o a tempo (per esempio il cambio dell&apos;olio
            ogni 15.000 km) o con una data, come assicurazione, bollo e revisione.
          </AppText>
        ) : null}

        {undated ? <UndatedCard title={undated.title} caption={undated.caption} vehicleId={selectedVehicle.id} from="scadenze" /> : null}

        {/* Senza scadenze il serbatoio arriva già con «Crea le scadenze proposte». */}
        {hasPlans && noTankId === selectedVehicle.id ? (
          <Card>
            <AppText variant="subtitle">Manca il serbatoio GPL</AppText>
            <AppText color={palette.textSecondary}>
              Il serbatoio dura 10 anni, poi va sostituito o collaudato. Vuoi che te lo ricordi?
            </AppText>
            <View style={styles.tankButtons}>
              <Button
                label="Non serve"
                variant="ghost"
                onPress={async () => {
                  try {
                    await dismissGplTankDeadline(db, selectedVehicle.id);
                    setNoTankId(null);
                  } catch (e) {
                    notify('Operazione non riuscita', e instanceof Error ? e.message : String(e));
                  }
                }}
              />
              <Button
                label="Aggiungi"
                icon="add"
                variant="secondary"
                onPress={() => router.push({ pathname: '/scadenza/nuova', params: { tipo: 'serbatoio_gpl' } })}
              />
            </View>
          </Card>
        ) : null}

        {dues.inactivePlans.length > 0 ? (
          <View>
            <SectionTitle>In pausa</SectionTitle>
            {dues.inactivePlans.map((plan) => (
              <ListRow
                key={plan.id}
                icon={planIcon(plan, categoryOf)}
                title={plan.name}
                subtitle={`${describeInterval(plan)} · in pausa`}
                onPress={() => router.push({ pathname: '/piano/[id]', params: { id: plan.id } })}
              />
            ))}
          </View>
        ) : null}
      </Screen>
      {/* Un solo pulsante per tutto quello che si vuole ricordare (17/12/2026), tondo come nelle altre
          schede (22/12/2026; prima «+ Nuova scadenza» in fondo all'elenco). */}
      <AddButton label="Nuova scadenza" href="/piano/aggiungi" hidden={addButton.hidden} />
    </View>
  );
}

const styles = StyleSheet.create({
  nextTitle: { marginBottom: SPACING.sm },
  strip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    borderWidth: 1,
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
  },
  more: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, minHeight: 44 },
  bold: { fontWeight: '600' },
  tankButtons: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: SPACING.sm },
  flex: { flex: 1 },
});
