/**
 * Scheda Scadenze (SPEC.md §6.2, S5): due sezioni, Manutenzione e Amministrative.
 * Dalla v1.1 (09/12/2026) la Manutenzione ha in cima la tendina "Tagliando" con il tagliando e i
 * suoi piani divisi per parte, e sotto "Altra manutenzione" (domain/tagliando.ts). Una volta sola
 * per auto può comparire la proposta "Sistema il tagliando".
 * Ordine: Scaduta → Probabilmente raggiunta → In arrivo → Da completare → OK; a parità, la data più vicina.
 * I piani disattivati sono in fondo, senza stato.
 * Dal widget "Prossime scadenze" (§9.7) arriva qui con "?apri=piano-<id>" o "?apri=scadenza-<id>":
 * il dettaglio si apre sopra questa scheda, così "Indietro" torna all'elenco. Con
 * "?apri=tagliando-<id>" (widget e Home) si apre la tendina del tagliando.
 */
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { confirm, notify } from '@/components/confirm';
import { DueRow, TagliandoRow } from '@/components/due-row';
import { AppText, Button, Card, Icon, ListRow, Screen, SectionTitle } from '@/components/ui';
import type { PlanDue, TagliandoDue } from '@/db/dues';
import { useDb } from '@/db/provider';
import { isTagliandoOpen, isTagliandoReviewed, loadTagliandoFixes, markTagliandoReviewed, setTagliandoOpen } from '@/db/tagliando';
import { addStandardPlansToVehicle } from '@/db/vehicles';
import { today, type IsoDate } from '@/domain/clock';
import { describeInterval } from '@/domain/plan';
import { proposePlans } from '@/domain/standard-plans';
import { hasTagliandoFixes, partLabel, tagliandoParts, type TagliandoGroup } from '@/domain/tagliando';
import { FUEL_LABELS } from '@/domain/vehicle';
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
  // Tendina del tagliando (ricordata su questo telefono) e proposta "Sistema il tagliando".
  const [open, setOpen] = useState(false);
  const [fixState, setFixState] = useState<{ vehicleId: string; available: boolean; reviewed: boolean } | null>(null);
  const { dataVersion } = useAppState();

  useFocusEffect(
    useCallback(() => {
      let active = true;
      (async () => {
        const isOpen = await isTagliandoOpen(db);
        if (active) setOpen((prev) => prev || isOpen);
        if (!selectedVehicle) return;
        const [fixes, reviewed] = await Promise.all([
          loadTagliandoFixes(db, selectedVehicle),
          isTagliandoReviewed(db, selectedVehicle.id),
        ]);
        if (active) setFixState({ vehicleId: selectedVehicle.id, available: hasTagliandoFixes(fixes), reviewed });
      })().catch(() => undefined);
      return () => {
        active = false;
      };
      // dataVersion: ricarica dopo ogni modifica ai dati
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [db, selectedVehicle, dataVersion]),
  );

  const toggleOpen = useCallback(
    (value?: boolean) => {
      setOpen((prev) => {
        const next = value ?? !prev;
        void setTagliandoOpen(db, next);
        return next;
      });
    },
    [db],
  );

  useEffect(() => {
    const target = parseWidgetTarget(apri);
    if (!target) return;
    // Tolto subito, per non riaprire il dettaglio tornando su questa scheda.
    router.setParams({ apri: undefined });
    if (target.kind === 'tagliando') {
      // Dalla Home o dal widget: tendina aperta (e ricordata).
      void setTagliandoOpen(db, true).then(() => setOpen(true));
    } else if (target.kind === 'piano') router.push({ pathname: '/piano/[id]', params: { id: target.id } });
    else router.push({ pathname: '/scadenza/[id]', params: { id: target.id } });
  }, [apri, db]);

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
  const proposed = proposePlans(selectedVehicle.fuelType, selectedVehicle);
  const fixes = fixState?.vehicleId === selectedVehicle.id ? fixState : null;
  const showFixCard = fixes !== null && fixes.available && !fixes.reviewed;
  const openFixes = () => router.push({ pathname: '/piano/sistema-tagliando', params: { vehicleId: selectedVehicle.id } });
  const postponeFixes = async () => {
    await markTagliandoReviewed(db, selectedVehicle.id);
    setFixState((prev) => (prev ? { ...prev, reviewed: true } : prev));
  };
  const fuelLabel = FUEL_LABELS[selectedVehicle.fuelType].toLowerCase();

  const createProposed = async () => {
    if (creating || proposed.length === 0) return;
    const ok = await confirm(
      'Creare i piani proposti?',
      `Creo i ${proposed.length} piani di solito previsti per un'auto ${fuelLabel} (${proposed.map((p) => p.name).join(', ')}) ` +
        "e le scadenze che mancano. Poi ti chiedo quando sono stati fatti l'ultima volta. Li puoi sempre cambiare o eliminare.",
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
      // Piani proposti: già "a posto", "Sistema il tagliando" non serve.
      await markTagliandoReviewed(db, selectedVehicle.id);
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
      {!hasPlans && proposed.length > 0 ? (
        <Card>
          <AppText variant="subtitle">Piani proposti</AppText>
          <AppText color={palette.textSecondary}>
            {`Questo veicolo non ha ancora piani di manutenzione. Posso creare quelli di solito previsti per un'auto ${fuelLabel}.`}
          </AppText>
          <Button
            label={creating ? 'Creo…' : 'Crea i piani proposti'}
            icon="playlist_add"
            onPress={createProposed}
            disabled={creating}
          />
        </Card>
      ) : null}

      {showFixCard ? (
        <Card>
          <View style={styles.cardTitle}>
            <Icon name="build" color={palette.primary} />
            <AppText variant="subtitle">Sistema il tagliando</AppText>
          </View>
          <AppText color={palette.textSecondary}>
            Ora i piani del tagliando stanno insieme. Ti propongo qualche modifica ai piani di questa auto (per esempio olio e
            filtri a ogni tagliando, e i freni): le controlli tu prima di applicarle.
          </AppText>
          <View style={styles.actions}>
            <View style={styles.flex}>
              <Button label="Non ora" variant="secondary" onPress={postponeFixes} />
            </View>
            <View style={styles.flex}>
              <Button label="Vedi le modifiche" onPress={openFixes} />
            </View>
          </View>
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
        ) : dues.tagliando ? (
          <>
            <TagliandoSection
              group={dues.tagliando}
              today={dues.today}
              open={open}
              onToggle={() => toggleOpen()}
              labelOf={(c) => categoryOf(c).label}
              onFix={fixes?.available && fixes.reviewed ? openFixes : null}
            />
            {dues.otherPlans.length > 0 ? (
              <>
                <AppText variant="caption" style={styles.subTitle}>
                  ALTRA MANUTENZIONE
                </AppText>
                {dues.otherPlans.map((due) => (
                  <DueRow key={due.id} due={due} today={dues.today} />
                ))}
              </>
            ) : null}
          </>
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

/** La tendina "Tagliando": chiusa una riga sola; aperta il tagliando e i suoi piani divisi per parte. */
function TagliandoSection({
  group,
  today: day,
  open,
  onToggle,
  labelOf,
  onFix,
}: {
  group: TagliandoGroup<PlanDue>;
  today: IsoDate;
  open: boolean;
  onToggle: () => void;
  labelOf: (category: string) => string;
  /** "Sistema il tagliando" in fondo alla tendina, dopo "Non ora" (null se non serve). */
  onFix: (() => void) | null;
}) {
  const palette = usePalette();
  const due: TagliandoDue = {
    kind: 'tagliando',
    id: group.tagliando.id,
    group,
    status: group.lead.status,
    date: group.lead.date,
    kmLeft: group.lead.kmLeft,
  };
  return (
    <View>
      <TagliandoRow due={due} today={day} open={open} onPress={onToggle} />
      {open ? (
        <View style={[styles.inside, { borderLeftColor: palette.border }]}>
          {/* Niente riga del piano "È il tagliando": ripeterebbe la riga in alto (scelta dell'utente
              del 09/12/2026). Il suo dettaglio si apre dal pulsante in fondo. */}
          {tagliandoParts(group.members, labelOf).map((part) => (
            <View key={part.category}>
              <AppText variant="caption" style={styles.subTitle}>
                {partLabel(part.category, labelOf).toUpperCase()}
              </AppText>
              {part.items.map((item) => (
                <DueRow key={item.id} due={item} today={day} />
              ))}
            </View>
          ))}
          <Button
            label="Apri il piano del tagliando"
            icon="arrow_forward"
            variant="ghost"
            onPress={() => router.push({ pathname: '/piano/[id]', params: { id: group.tagliando.id } })}
          />
          {onFix ? <Button label="Sistema il tagliando" icon="build" variant="ghost" onPress={onFix} /> : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  cardTitle: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  inside: { marginLeft: SPACING.sm, paddingLeft: SPACING.md, borderLeftWidth: 2 },
  subTitle: { fontWeight: '700', letterSpacing: 0.5, marginTop: SPACING.md },
  actions: { flexDirection: 'row', gap: SPACING.sm, marginTop: SPACING.md },
  flex: { flex: 1 },
  empty: { paddingVertical: SPACING.sm },
});
