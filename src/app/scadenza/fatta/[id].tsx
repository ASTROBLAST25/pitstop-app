/**
 * "Segna come pagata/fatta" (SPEC.md §6.2, S7; §7.4): data, importo e prossima scadenza proposta.
 * - Assicurazione, bollo, altro: scadenza precedente + ricorrenza (non la data di pagamento).
 * - Revisione: fine del mese, 24 mesi dopo la data in cui è stata fatta.
 * - Serbatoio GPL: 10 anni dopo la data del nuovo collaudo.
 * La data proposta resta modificabile; cambiando la data sopra viene ricalcolata,
 * finché l'utente non la cambia a mano.
 * Dopo il salvataggio (v1.1, scelta dell'utente del 09/12/2026) un avviso dice la prossima scadenza
 * ("Pagata. Prossima: 31/01/2028"). Aperta dalla pagina della scadenza (`da=scadenza`) si passa alla
 * scadenza nuova, invece di tornare a quella appena chiusa; dall'elenco si torna all'elenco.
 */
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { notify, toast } from '@/components/confirm';
import { DateField } from '@/components/date-field';
import { AppText, Button, Card, Screen, TextField } from '@/components/ui';
import { getDeadline, markDeadlineDone } from '@/db/deadlines';
import { useDb } from '@/db/provider';
import { today, type IsoDate } from '@/domain/clock';
import { deadlineTitle, doneVerb, validateDoneDraft, type AdminDeadline, type DoneDraft } from '@/domain/deadline';
import { formatDate } from '@/domain/format';
import { isTyreType, monthsText, proposeNextDue, type AdminType } from '@/domain/schedule';
import { useAppState } from '@/state/app-state';
import { SPACING } from '@/theme/colors';
import { allowExit, useUnsavedGuard } from '@/components/unsaved';

const DATE_LABELS: Record<AdminType, string> = {
  assicurazione: 'Data del pagamento',
  bollo: 'Data del pagamento',
  revisione: 'Data in cui è stata fatta',
  serbatoio_gpl: 'Data del nuovo collaudo o della sostituzione',
  gomme_invernali: 'Data in cui le hai montate',
  gomme_estive: 'Data in cui le hai montate',
  altro: 'Data',
};

export default function MarkDoneScreen() {
  const { id, da } = useLocalSearchParams<{ id: string; da?: string }>();
  const db = useDb();
  const { refresh } = useAppState();
  const [deadline, setDeadline] = useState<AdminDeadline | null>(null);
  const [missing, setMissing] = useState(false);
  const [draft, setDraft] = useState<DoneDraft>({ doneDate: null, amountText: '', nextDueDate: null });
  const [nextTouched, setNextTouched] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<keyof DoneDraft, string>>>({});
  const [saving, setSaving] = useState(false);
  // "Uscire senza salvare?" se l'utente ha scritto qualcosa (v1.1).
  const [dirty, setDirty] = useState(false);
  useUnsavedGuard(dirty);

  useEffect(() => {
    let active = true;
    getDeadline(db, id).then((found) => {
      if (!active) return;
      if (!found || found.status !== 'aperta') {
        setMissing(true);
        return;
      }
      const day = today();
      setDeadline(found);
      setDraft({
        doneDate: day,
        amountText: '',
        nextDueDate: proposeNextDue(found.type, found.dueDate, day, found.recurrenceMonths),
      });
    });
    return () => {
      active = false;
    };
  }, [db, id]);

  if (missing) {
    return (
      <Screen>
        <AppText>Questa scadenza non è più aperta.</AppText>
      </Screen>
    );
  }
  if (!deadline) return <Screen>{null}</Screen>;

  const verb = doneVerb(deadline.type);

  const changeDoneDate = (value: IsoDate | null) => {
    setDraft((prev) => ({
      ...prev,
      doneDate: value,
      nextDueDate:
        nextTouched || value === null
          ? prev.nextDueDate
          : proposeNextDue(deadline.type, deadline.dueDate, value, deadline.recurrenceMonths),
    }));
    setErrors((prev) => ({ ...prev, doneDate: undefined, nextDueDate: undefined }));
  };

  const save = async () => {
    if (saving) return;
    const result = validateDoneDraft(draft, { type: deadline.type, today: today() });
    if (!result.ok) {
      setErrors(result.errors);
      notify('Controlla i dati', 'Alcuni campi non sono validi: sono segnati in rosso.', 'warning');
      return;
    }
    setSaving(true);
    try {
      const nextId = await markDeadlineDone(db, deadline.id, result.value);
      await refresh();
      allowExit();
      router.back();
      // Dalla pagina della scadenza: al suo posto si apre quella nuova.
      if (da === 'scadenza' && nextId) router.replace({ pathname: '/scadenza/[id]', params: { id: nextId } });
      const next = result.value.nextDueDate;
      toast(next ? `${verb.past}. Prossima: ${formatDate(next)}` : `${verb.past}.`);
    } catch (e) {
      notify('Salvataggio non riuscito', e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  const nextHint =
    deadline.type === 'revisione'
      ? 'Entro la fine del mese, 2 anni dopo la revisione.'
      : deadline.type === 'serbatoio_gpl'
        ? '10 anni dopo il collaudo.'
        : isTyreType(deadline.type)
          ? `Lo stesso giorno dell'anno dopo${deadline.dueDate ? ` (prima era il ${formatDate(deadline.dueDate)})` : ''}, anche se le monti prima.`
          : deadline.recurrenceMonths
          ? `La scadenza di prima${deadline.dueDate ? ` (${formatDate(deadline.dueDate)})` : ''} più ${monthsText(deadline.recurrenceMonths)}, non la data del pagamento.`
          : 'Lascia vuoto se non si ripete.';

  return (
    <Screen>
      {isTyreType(deadline.type) ? <Stack.Screen options={{ title: 'Gomme montate' }} /> : null}
      <AppText variant="subtitle">{`${deadlineTitle(deadline)}: ${verb.action.toLowerCase()}`}</AppText>
      <Card style={{ gap: SPACING.lg }}>
        <DateField
          label={DATE_LABELS[deadline.type]}
          required
          clearable={false}
          value={draft.doneDate}
          onChange={changeDoneDate}
          maximumDate={today()}
          error={errors.doneDate}
        />
        <TextField
          label={deadline.type === 'assicurazione' || deadline.type === 'bollo' ? 'Importo pagato (€)' : 'Costo (€)'}
          value={draft.amountText}
          onChangeText={(t) => {
            setDirty(true);
            setDraft((prev) => ({ ...prev, amountText: t }));
            setErrors((prev) => ({ ...prev, amountText: undefined }));
          }}
          error={errors.amountText}
          keyboardType="decimal-pad"
          placeholder="Es. 350,00"
          hint="Facoltativo. Conterà nei costi."
        />
      </Card>
      <Card style={{ gap: SPACING.sm }}>
        <View>
          <DateField
            label="Prossima scadenza"
            required={deadline.type !== 'altro'}
            clearable={deadline.type === 'altro'}
            value={draft.nextDueDate}
            onChange={(v) => {
              setNextTouched(true);
              setDirty(true);
              setDraft((prev) => ({ ...prev, nextDueDate: v }));
              setErrors((prev) => ({ ...prev, nextDueDate: undefined }));
            }}
            error={errors.nextDueDate}
            hint={`Proposta: ${nextHint} Puoi cambiarla.`}
          />
        </View>
      </Card>
      <Button label={saving ? 'Salvataggio…' : 'Salva'} icon="check" onPress={save} disabled={saving} />
    </Screen>
  );
}
