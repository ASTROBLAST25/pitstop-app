/**
 * Manutenzione: dettaglio (SPEC.md §6.2, S6).
 * Stato e spiegazione del calcolo ("Scade il 15/03/2027 o a 212.000 km"; con la stima dei km se arriva prima),
 * storico degli interventi collegati; in fondo le azioni meno usate (tagliando, pausa) ed Elimina.
 * Dal 09/12/2026 (scelte dell'utente): il modulo si apre a parte con la matita (piano/modifica/[id]),
 * come per gli interventi; niente più «Aggiungi al calendario» (la data di una manutenzione si sposta
 * con i km e il calendario manderebbe un secondo avviso: resta solo nelle scadenze).
 * Dal 09/12/2026, se l'auto ha il tagliando: "Metti nel tagliando" / "Togli dal tagliando".
 */
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { confirm, notify, toast } from '@/components/confirm';
import { offerUndo } from '@/components/undo';
import { StatusBadge } from '@/components/due-row';
import { EditInHeader } from '@/components/header-buttons';
import { ActionList, AppText, Button, Card, ListRow, Screen } from '@/components/ui';
import { CategoryBubble } from '@/components/visuals';
import { loadVehicleDues, planBase, type PlanDue } from '@/db/dues';
import {
  deletePlan,
  getPlan,
  listPlanServices,
  setPlanActive,
  setPlanServiceSlot,
  type LinkedService,
  type PlanWithLastService,
} from '@/db/plans';
import { useDb } from '@/db/provider';
import { takeSnapshot } from '@/db/undo';
import { today, type IsoDate } from '@/domain/clock';
import { formatDate, formatKm } from '@/domain/format';
import { partLifeTexts } from '@/domain/part-life';
import { describeBase, describeInterval } from '@/domain/plan';
import { explainPlan, planFeminine } from '@/domain/schedule';
import { inferServiceSlot, SERVICE_SLOT_LABELS } from '@/domain/standard-plans';
import { isInTagliando } from '@/domain/tagliando';
import { useAppState, useCategoryInfo } from '@/state/app-state';
import { SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';
import { allowExit } from '@/components/unsaved';

interface Loaded {
  plan: PlanWithLastService;
  due: PlanDue | null;
  history: LinkedService[];
  /** Sotto ogni intervento: quanto è durato il pezzo, o da quanto è in uso (P109). */
  lives: (string | null)[];
  today: IsoDate;
  /** Il tagliando dell'auto (piano attivo "È il tagliando"), se c'è e non è questo piano. */
  tagliando: PlanWithLastService | null;
}

export default function PlanScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const db = useDb();
  const palette = usePalette();
  const { refresh, dataVersion, selectedVehicle } = useAppState();
  const categoryOf = useCategoryInfo();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [missing, setMissing] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      (async () => {
        const plan = await getPlan(db, id);
        if (!active) return;
        if (!plan) {
          setMissing(true);
          return;
        }
        const day = today();
        const [dues, history] = await Promise.all([loadVehicleDues(db, plan.vehicleId, day), listPlanServices(db, id)]);
        const tagliando = dues.tagliando && dues.tagliando.tagliando.id !== id ? dues.tagliando.tagliando.plan : null;
        const lives = partLifeTexts(plan, history, planBase(plan), { date: day, km: dues.kmNow });
        if (active) setLoaded({ plan, due: dues.plans.find((p) => p.id === id) ?? null, history, lives, today: day, tagliando });
      })();
      return () => {
        active = false;
      };
      // dataVersion: ricarica dopo ogni modifica ai dati
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [db, id, dataVersion]),
  );

  if (missing) {
    return (
      <Screen>
        <AppText>Questo lavoro non esiste più.</AppText>
      </Screen>
    );
  }
  if (!loaded) return <Screen>{null}</Screen>;
  const { plan, due, history, lives } = loaded;

  const toggleActive = async () => {
    if (plan.active) {
      const ok = await confirm(
        'Mettere in pausa?',
        'Finché è in pausa non ti avvisa. Gli interventi fatti restano e puoi riprenderla quando vuoi.',
        { confirmLabel: 'Metti in pausa' },
      );
      if (!ok) return;
    }
    try {
      await setPlanActive(db, plan.id, !plan.active);
      await refresh();
    } catch (e) {
      notify('Operazione non riuscita', e instanceof Error ? e.message : String(e));
    }
  };

  const inTagliando = isInTagliando(plan.serviceSlot);
  const moveTagliando = async () => {
    const tagliando = loaded.tagliando;
    if (!tagliando) return;
    // Con lo stesso intervallo del tagliando "a ogni tagliando", altrimenti "quando tocca".
    const slot = inTagliando ? 'parte' : inferServiceSlot(plan, tagliando) === 'ogni' ? 'ogni' : 'alterno';
    try {
      await setPlanServiceSlot(db, plan.id, slot);
      await refresh();
      allowExit();
      if (slot === 'parte') {
        // Fuori dal tagliando tiene l'intervallo preso dal tagliando: lo si dice e si può cambiare
        // subito (scelta dell'utente del 21/12/2026; quello di prima non resta salvato).
        const change = await confirm(
          'Tolto dal tagliando',
          `Ora ha il suo avviso: ${describeInterval(plan)}. Se prima era diverso, tocca «Cambia».`,
          { confirmLabel: 'Cambia', cancelLabel: 'Va bene', icon: 'check' },
        );
        if (change) router.replace({ pathname: '/piano/modifica/[id]', params: { id: plan.id } });
        else router.back();
        return;
      }
      // Si torna alle Scadenze, dove il piano si vede nel suo nuovo posto (restando qui il modulo
      // si ricreerebbe e la pagina salterebbe).
      router.back();
      toast(`Messo nel tagliando: «${SERVICE_SLOT_LABELS[slot]}»`);
    } catch (e) {
      notify('Operazione non riuscita', e instanceof Error ? e.message : String(e));
    }
  };

  const remove = async () => {
    const ok = await confirm(
      'Eliminare la scadenza?',
      `La scadenza «${plan.name}» verrà eliminata. Gli interventi restano, perdono solo il collegamento a questa scadenza.`,
      { confirmLabel: 'Elimina', destructive: true },
    );
    if (!ok) return;
    try {
      const snapshot = await takeSnapshot(db, 'piano', plan.id);
      await deletePlan(db, plan.id);
      offerUndo(db, 'Scadenza eliminata', snapshot, refresh);
      await refresh();
      allowExit();
      router.back();
    } catch (e) {
      notify('Eliminazione non riuscita', e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <Screen>
      <EditInHeader href={{ pathname: '/piano/modifica/[id]', params: { id: plan.id } }} />
      <Card>
        <View style={styles.titleRow}>
          <CategoryBubble category={plan.category} templateItemKey={plan.templateItemKey} icon={plan.icon} size={48} />
          <AppText variant="title" style={styles.flex}>
            {plan.name}
          </AppText>
        </View>
        <AppText color={palette.textSecondary}>{`${categoryOf(plan.category).label} · ${describeInterval(plan)}`}</AppText>
        {due ? (
          <>
            <View style={styles.statusRow}>
              <StatusBadge status={due.status} feminine={planFeminine(plan.serviceSlot)} dueToday={due.schedule.dueToday} />
            </View>
            <AppText>{explainPlan(due.schedule)}</AppText>
            <AppText variant="caption">{describeBase(due.schedule.base)}</AppText>
          </>
        ) : (
          <AppText color={palette.textSecondary}>In pausa: nessun avviso.</AppText>
        )}
      </Card>
      {plan.active && plan.vehicleId === selectedVehicle?.id ? (
        <Button
          label={plan.serviceSlot === 'tagliando' ? 'Ho fatto il tagliando' : 'Segna come fatta'}
          icon="check"
          onPress={() => router.push({ pathname: '/intervento/nuovo', params: { lavoro: plan.id } })}
        />
      ) : null}

      <Card style={{ gap: SPACING.xs }}>
        <AppText variant="subtitle">{`Interventi collegati (${history.length})`}</AppText>
        {history.length === 0 ? (
          <AppText variant="caption">
            Nessuno. Quando registri un intervento, spunta questo lavoro in «Cosa hai fatto?»: la scadenza ripartirà da lì.
          </AppText>
        ) : (
          history.map((s, i) => (
            <ListRow
              key={s.id}
              icon="build"
              title={s.title}
              subtitle={[`${formatDate(s.date)} · ${formatKm(s.km)}`, lives[i]].filter(Boolean).join('\n')}
              subtitleLines={4}
              onPress={() => router.push({ pathname: '/intervento/[id]', params: { id: s.id } })}
            />
          ))
        )}
      </Card>

      <ActionList
        actions={[
          ...(loaded.tagliando && plan.serviceSlot !== 'tagliando'
            ? [
                {
                  label: inTagliando ? 'Togli dal tagliando' : 'Metti nel tagliando',
                  icon: inTagliando ? ('remove_circle_outline' as const) : ('add_circle_outline' as const),
                  onPress: moveTagliando,
                },
              ]
            : []),
          {
            label: plan.active ? 'Metti in pausa' : 'Riprendi',
            icon: plan.active ? 'pause_circle' : 'play_circle',
            onPress: toggleActive,
          },
        ]}
      />
      <Button label="Elimina la scadenza" icon="delete" variant="danger" onPress={remove} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  statusRow: { flexDirection: 'row', marginTop: SPACING.xs },
  flex: { flex: 1 },
});
