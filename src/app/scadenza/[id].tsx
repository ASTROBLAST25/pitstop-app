/**
 * Scadenza amministrativa: dettaglio (SPEC.md §6.2, S7).
 * Stato, data (stimata o confermata), ricorrenza, storico dei pagamenti;
 * "Segna come pagata/fatta", "Aggiungi al calendario" (v1.1, §9.6), in fondo Modifica ed Elimina.
 * Dal 09/12/2026 (scelta dell'utente) il modulo si apre a parte con «Modifica» (scadenza/modifica/[id]).
 * Da qui "Segna come pagata" passa `da=scadenza`: dopo il salvataggio si apre la scadenza nuova.
 * Pagamenti (v1.6, scelta dell'utente del 16/12/2026): ogni riga dello Storico si tocca e apre il suo
 * pagamento; un pagamento (scadenza già fatta) ha «Modifica» (data e importo) ed «Elimina».
 */
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { confirm, notify } from '@/components/confirm';
import { offerUndo } from '@/components/undo';
import { StatusBadge, TitleWithStatus } from '@/components/due-row';
import { EditInHeader } from '@/components/header-buttons';
import { ActionList, AppText, Button, Card, Icon, Screen } from '@/components/ui';
import { AdminBubble } from '@/components/visuals';
import { deleteDeadline, getDeadline, listDeadlineHistory, setDeadlineDueDate } from '@/db/deadlines';
import { useDb } from '@/db/provider';
import { takeSnapshot } from '@/db/undo';
import { dismissGplTankDeadline } from '@/db/vehicles';
import { deadlineCalendarEvent } from '@/domain/calendar';
import { today, type IsoDate } from '@/domain/clock';
import { deadlineTitle, doneVerb, type AdminDeadline } from '@/domain/deadline';
import { afterStatusLabel } from '@/domain/due-text';
import { formatDate, formatEuro, withArticle } from '@/domain/format';
import {
  adminFeminine,
  computeAdminSchedule,
  describeAdmin,
  describeRecurrence,
  gplTankTestDate,
  isTyreType,
  type AdminSchedule,
} from '@/domain/schedule';
import { addToCalendar } from '@/export/calendar';
import { useAppState } from '@/state/app-state';
import { SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';
import { allowExit } from '@/components/unsaved';
import { takeNextToOpen } from '@/state/next-deadline';

/** "Segna come pagata" aperto da questa pagina: dopo il salvataggio si apre la scadenza nuova. */
const markDone = (id: string) => router.push({ pathname: '/scadenza/fatta/[id]', params: { id, da: 'scadenza' } });
interface Loaded {
  deadline: AdminDeadline;
  schedule: AdminSchedule;
  today: IsoDate;
  history: AdminDeadline[];
}

export default function DeadlineScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const db = useDb();
  const palette = usePalette();
  const { refresh, dataVersion, vehicles } = useAppState();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [missing, setMissing] = useState(false);

  useFocusEffect(
    useCallback(() => {
      // Tornando da «Segna come pagata/fatta»: si passa alla scadenza nuova (state/next-deadline.ts).
      const next = takeNextToOpen(id);
      if (next) {
        router.setParams({ id: next });
        return;
      }
      let active = true;
      (async () => {
        const deadline = await getDeadline(db, id);
        if (!active) return;
        if (!deadline) {
          setMissing(true);
          return;
        }
        // Su un pagamento lo Storico mostra gli altri, non se stesso (toccandolo si riaprirebbe questa pagina).
        const history = (await listDeadlineHistory(db, deadline)).filter((h) => h.id !== deadline.id);
        const day = today();
        if (active) setLoaded({ deadline, history, today: day, schedule: computeAdminSchedule(deadline.dueDate, day, deadline.recurrenceMonths) });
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
        <AppText>Questa scadenza non esiste più.</AppText>
      </Screen>
    );
  }
  if (!loaded) return <Screen>{null}</Screen>;
  const { deadline: d, schedule, history } = loaded;
  const verb = doneVerb(d.type);
  const isOpen = d.status === 'aperta';
  const vehicleName = vehicles.find((v) => v.id === d.vehicleId)?.name ?? 'Auto';
  const calendarEvent = isOpen ? deadlineCalendarEvent(d, vehicleName, loaded.today) : null;

  const confirmDate = async () => {
    try {
      await setDeadlineDueDate(db, d.id, d.dueDate, false);
      await refresh();
    } catch (e) {
      notify('Operazione non riuscita', e instanceof Error ? e.message : String(e));
    }
  };

  const paymentText = [d.doneDate ? `${verb.past.toLowerCase()} ${withArticle('il', d.doneDate)}` : null, d.amountCents !== null ? `(${formatEuro(d.amountCents)})` : null]
    .filter(Boolean)
    .join(' ');
  const remove = async () => {
    const ok = isOpen
      ? await confirm(
          'Eliminare la scadenza?',
          `«${deadlineTitle(d)}» verrà eliminata. Lo storico dei pagamenti già fatti resta.`,
          { confirmLabel: 'Elimina', destructive: true },
        )
      : await confirm(
          'Eliminare dallo storico?',
          `Si toglie dallo storico e dai costi: ${deadlineTitle(d)}, ${paymentText}.`,
          { confirmLabel: 'Elimina', destructive: true },
        );
    if (!ok) return;
    try {
      const snapshot = await takeSnapshot(db, 'scadenza', d.id);
      if (d.type === 'serbatoio_gpl') await dismissGplTankDeadline(db, d.vehicleId);
      await deleteDeadline(db, d.id);
      offerUndo(db, isOpen ? 'Scadenza eliminata' : 'Eliminato dallo storico', snapshot, refresh);
      await refresh();
      allowExit();
      router.back();
    } catch (e) {
      notify('Eliminazione non riuscita', e instanceof Error ? e.message : String(e));
    }
  };

  const rows: [string, string][] = [];
  if (d.dueDate) rows.push(['Scadenza', formatDate(d.dueDate)]);
  if (d.type === 'serbatoio_gpl' && d.dueDate) rows.push(['Installazione o collaudo', formatDate(gplTankTestDate(d.dueDate))]);
  rows.push(['Si ripete', d.recurrenceMonths === null ? 'no' : describeRecurrence(d.recurrenceMonths)]);
  if (!isOpen && d.doneDate) rows.push([verb.past, formatDate(d.doneDate)]);
  if (!isOpen && d.amountCents !== null) rows.push(['Importo', formatEuro(d.amountCents)]);

  return (
    <Screen>
      <EditInHeader href={{ pathname: isOpen ? '/scadenza/modifica/[id]' : '/scadenza/pagamento/[id]', params: { id: d.id } }} />
      <Card>
        <View style={styles.titleRow}>
          <AdminBubble type={d.type} icon={d.icon} size={48} />
          <TitleWithStatus title={deadlineTitle(d)}>
            {isOpen ? (
              <StatusBadge status={schedule.status} feminine={adminFeminine(d.type)} dueToday={schedule.dueToday} />
            ) : null}
          </TitleWithStatus>
        </View>
        {isOpen ? (
          <AppText>{afterStatusLabel(describeAdmin(schedule, d.dueDate, loaded.today, d.isEstimated, d.type))}</AppText>
        ) : (
          <AppText color={palette.textSecondary}>{`${verb.past}: fa parte dello storico.`}</AppText>
        )}
        {rows.map(([label, value]) => (
          <View key={label} style={styles.dataRow}>
            <AppText variant="label">{label}</AppText>
            <AppText style={styles.value}>{value}</AppText>
          </View>
        ))}
        {d.notes ? <AppText variant="caption">{d.notes}</AppText> : null}
      </Card>

      {isOpen && d.isEstimated ? (
        <Card>
          <View style={styles.titleRow}>
            <Icon name="help" color={palette.warning} />
            <AppText variant="subtitle" style={styles.flex}>
              Data stimata
            </AppText>
          </View>
          <AppText color={palette.textSecondary}>
            {"L'ho calcolata dalla data di immatricolazione. Conferma la data o inserisci l'ultima revisione fatta."}
          </AppText>
          <Button label="La data è giusta" icon="check" variant="secondary" onPress={confirmDate} />
          <Button
            label="Inserisci l'ultima revisione fatta"
            icon="history"
            variant="secondary"
            onPress={() => markDone(d.id)}
          />
        </Card>
      ) : null}

      {isOpen && d.dueDate ? (
        <Button
          label={isTyreType(d.type) ? 'Ho montato le gomme' : verb.action}
          icon="task_alt"
          onPress={() =>
            // Gomme (v1.1, scelta dell'utente del 09/12/2026): si registra un intervento "Gomme",
            // che chiude questa scadenza; il costo va solo nell'intervento.
            isTyreType(d.type)
              ? router.push({ pathname: '/intervento/nuovo', params: { gomme: d.id } })
              : markDone(d.id)
          }
        />
      ) : null}

      {history.length > 0 ? (
        <Card style={{ gap: SPACING.xs }}>
          <AppText variant="subtitle">Storico</AppText>
          {history.map((h) => {
            const text = [`${verb.past} ${h.doneDate ? withArticle('il', h.doneDate) : 'il —'}`, h.amountCents !== null ? formatEuro(h.amountCents) : null]
              .filter(Boolean)
              .join(' · ');
            return (
              <Pressable
                key={h.id}
                accessibilityRole="button"
                accessibilityLabel={`${text}. Apri`}
                onPress={() => router.push({ pathname: '/scadenza/[id]', params: { id: h.id } })}
                android_ripple={{ color: palette.surfaceAlt }}
                style={styles.historyRow}>
                <AppText color={palette.text} style={styles.flex}>
                  {text}
                </AppText>
                <Icon name="chevron_right" color={palette.muted} />
              </Pressable>
            );
          })}
        </Card>
      ) : null}

      {calendarEvent ? (
        <ActionList
          actions={[{ label: 'Aggiungi al calendario', icon: 'calendar_add_on', onPress: () => addToCalendar(calendarEvent) }]}
        />
      ) : null}
      <Button label={isOpen ? 'Elimina la scadenza' : 'Elimina'} icon="delete" variant="danger" onPress={remove} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  dataRow: { flexDirection: 'row', justifyContent: 'space-between', gap: SPACING.md, paddingVertical: 2 },
  value: { flexShrink: 1, textAlign: 'right' },
  historyRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, minHeight: 48 },
  flex: { flex: 1 },
});
