/**
 * Piano di manutenzione: dettaglio e modifica (SPEC.md §6.2, S6).
 * Stato e spiegazione del calcolo ("Scade il 15/03/2027 o a 212.000 km; stima per i km: 18/08/2029"),
 * "Aggiungi al calendario" (v1.1, §9.6), storico degli interventi collegati, modulo, Disattiva/Attiva, Elimina.
 */
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { confirm, notify } from '@/components/confirm';
import { StatusBadge } from '@/components/due-row';
import { PlanForm } from '@/components/plan-form';
import { AppText, Button, Card, ListRow, Screen } from '@/components/ui';
import { CategoryBubble } from '@/components/visuals';
import { loadVehicleDues, type PlanDue } from '@/db/dues';
import { deletePlan, getPlan, listPlanServices, setPlanActive, type LinkedService, type PlanWithLastService } from '@/db/plans';
import { useDb } from '@/db/provider';
import { planCalendarEvent } from '@/domain/calendar';
import { today, type IsoDate } from '@/domain/clock';
import { formatDate, formatKm } from '@/domain/format';
import { describeInterval } from '@/domain/plan';
import { explainPlan, type PlanBase } from '@/domain/schedule';
import { addToCalendar } from '@/export/calendar';
import { useAppState, useCategoryInfo } from '@/state/app-state';
import { SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

interface Loaded {
  plan: PlanWithLastService;
  due: PlanDue | null;
  history: LinkedService[];
  today: IsoDate;
}

function describeBase(base: PlanBase | null): string {
  if (!base) return 'Ultima esecuzione: non indicata.';
  const km = base.km !== null ? ` a ${formatKm(base.km)}` : '';
  return base.source === 'intervento'
    ? `Ultima volta: intervento del ${formatDate(base.date)}${km}.`
    : `Ultima volta: ${formatDate(base.date)}${km} (inserita a mano).`;
}

export default function PlanScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const db = useDb();
  const palette = usePalette();
  const { refresh, dataVersion, vehicles } = useAppState();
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
        if (active) setLoaded({ plan, due: dues.plans.find((p) => p.id === id) ?? null, history, today: day });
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
        <AppText>Questo piano non esiste più.</AppText>
      </Screen>
    );
  }
  if (!loaded) return <Screen>{null}</Screen>;
  const { plan, due, history } = loaded;
  const vehicleName = vehicles.find((v) => v.id === plan.vehicleId)?.name ?? 'Veicolo';
  const calendarEvent = due ? planCalendarEvent(plan, due.schedule, vehicleName, loaded.today) : null;

  const toggleActive = async () => {
    if (plan.active) {
      const ok = await confirm(
        'Disattivare il piano?',
        'Un piano disattivato non ha stato e non manda avvisi. Lo storico resta e puoi riattivarlo quando vuoi.',
        { confirmLabel: 'Disattiva' },
      );
      if (!ok) return;
    }
    try {
      await setPlanActive(db, plan.id, !plan.active);
      await refresh();
    } catch (e) {
      notify('Non riuscito', e instanceof Error ? e.message : String(e));
    }
  };

  const remove = async () => {
    const ok = await confirm(
      'Eliminare il piano?',
      `Il piano "${plan.name}" verrà eliminato. Gli interventi restano, perdono solo il collegamento a questo piano. L'operazione non si può annullare.`,
      { confirmLabel: 'Elimina', destructive: true },
    );
    if (!ok) return;
    try {
      await deletePlan(db, plan.id);
      await refresh();
      router.back();
    } catch (e) {
      notify('Eliminazione non riuscita', e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <Screen>
      <Card>
        <View style={styles.titleRow}>
          <CategoryBubble category={plan.category} templateItemKey={plan.templateItemKey} size={48} />
          <AppText variant="title" style={styles.flex}>
            {plan.name}
          </AppText>
        </View>
        <AppText color={palette.textSecondary}>{`${categoryOf(plan.category).label} · ${describeInterval(plan)}`}</AppText>
        {due ? (
          <>
            <View style={styles.statusRow}>
              <StatusBadge status={due.status} dueToday={due.schedule.dueToday} />
            </View>
            <AppText>{explainPlan(due.schedule)}</AppText>
            <AppText variant="caption">{describeBase(due.schedule.base)}</AppText>
          </>
        ) : (
          <AppText color={palette.textSecondary}>Piano disattivato: nessuno stato e nessun avviso.</AppText>
        )}
      </Card>
      {calendarEvent ? (
        <Button
          label="Aggiungi al calendario"
          icon="calendar_add_on"
          variant="secondary"
          onPress={() => addToCalendar(calendarEvent)}
        />
      ) : null}

      <Card style={{ gap: SPACING.xs }}>
        <AppText variant="subtitle">{`Interventi collegati (${history.length})`}</AppText>
        {history.length === 0 ? (
          <AppText variant="caption">
            Nessuno. Quando registri un intervento, spunta questo piano tra i &quot;Piani eseguiti&quot;: la scadenza ripartirà da lì.
          </AppText>
        ) : (
          history.map((s) => (
            <ListRow
              key={s.id}
              icon="build"
              title={s.title}
              subtitle={`${formatDate(s.date)} · ${formatKm(s.km)}`}
              onPress={() => router.push({ pathname: '/intervento/[id]', params: { id: s.id } })}
            />
          ))
        )}
      </Card>

      <AppText variant="subtitle">Modifica</AppText>
      <PlanForm
        key={plan.updatedAt}
        mode="edit"
        plan={plan}
        lastService={plan.lastService}
        onSaved={async () => {
          await refresh();
          router.back();
        }}
      />

      <Button
        label={plan.active ? 'Disattiva il piano' : 'Riattiva il piano'}
        icon={plan.active ? 'toggle_off' : 'toggle_on'}
        variant="secondary"
        onPress={toggleActive}
      />
      <Button label="Elimina il piano" icon="delete" variant="danger" onPress={remove} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  statusRow: { flexDirection: 'row', marginTop: SPACING.xs },
  flex: { flex: 1 },
});
