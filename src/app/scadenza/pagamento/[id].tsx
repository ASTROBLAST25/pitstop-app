/**
 * «Modifica» di una voce dello Storico (v1.6, scelta dell'utente del 16/12/2026): corregge data e importo di una
 * scadenza già pagata o fatta (bollo, assicurazione, revisione…). Si apre dalla pagina del pagamento
 * (Storico della scadenza o Costi).
 * - Gomme: niente importo, perché il costo sta nell'intervento "Gomme" che le ha chiuse.
 * - Revisione e serbatoio GPL senza importo (dal 21/12/2026, P82): il costo sta nell'intervento
 *   «Revisione» o «Collaudo serbatoio GPL». Quelle di prima con un importo lo tengono, modificabile.
 * - Se la nuova data sposterebbe la prossima scadenza (revisione, serbatoio GPL), salvando PitStop
 *   chiede «Spostare anche la prossima scadenza?»; con «No» la prossima resta com'è.
 */
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';

import { confirm, notify, notifyCheckData, toast } from '@/components/confirm';
import { DateField } from '@/components/date-field';
import { AppText, Card, SaveButton, Screen, TextField } from '@/components/ui';
import { allowExit, useUnsavedGuard } from '@/components/unsaved';
import { getDeadline, getNextOpenDeadline, updatePayment } from '@/db/deadlines';
import { useDb } from '@/db/provider';
import { today, type IsoDate } from '@/domain/clock';
import {
  deadlineTitle,
  DONE_DATE_LABELS,
  doneVerb,
  validatePaymentDraft,
  type AdminDeadline,
  type PaymentDraft,
} from '@/domain/deadline';
import { formatDate, withArticle } from '@/domain/format';
import { isDeadlineJobCategory } from '@/domain/service';
import { isTyreType, proposeNextDue } from '@/domain/schedule';
import { useAppState } from '@/state/app-state';
import { SPACING } from '@/theme/colors';

interface Loaded {
  payment: AdminDeadline;
  next: AdminDeadline | null;
}

export default function EditPaymentScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const db = useDb();
  const { refresh } = useAppState();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [missing, setMissing] = useState(false);
  const [draft, setDraft] = useState<PaymentDraft>({ doneDate: null, amountText: '' });
  const [errors, setErrors] = useState<Partial<Record<keyof PaymentDraft, string>>>({});
  const [saving, setSaving] = useState(false);
  // `saving` cambia solo al prossimo disegno: due tocchi ravvicinati passerebbero entrambi.
  const locked = useRef(false);
  const [dirty, setDirty] = useState(false);
  useUnsavedGuard(dirty);

  useEffect(() => {
    let active = true;
    (async () => {
      const payment = await getDeadline(db, id);
      if (!active) return;
      if (!payment || payment.status !== 'fatta') {
        setMissing(true);
        return;
      }
      const next = await getNextOpenDeadline(db, payment.id);
      if (!active) return;
      setLoaded({ payment, next });
      setDraft({
        doneDate: payment.doneDate,
        amountText: payment.amountCents === null ? '' : (payment.amountCents / 100).toFixed(2).replace('.', ','),
      });
    })();
    return () => {
      active = false;
    };
  }, [db, id]);

  if (missing) {
    return (
      <Screen>
        <AppText>Questa voce dello storico non esiste più.</AppText>
      </Screen>
    );
  }
  if (!loaded) return <Screen>{null}</Screen>;
  const { payment, next } = loaded;
  const tyres = isTyreType(payment.type);
  const costInService = isDeadlineJobCategory(payment.type) && payment.amountCents === null;

  /** La nuova data della prossima scadenza, se la data corretta la sposterebbe; altrimenti null. */
  const movedNextDue = (newDate: IsoDate): IsoDate | null => {
    if (!next || !payment.doneDate || newDate === payment.doneDate) return null;
    const before = proposeNextDue(payment.type, payment.dueDate, payment.doneDate, payment.recurrenceMonths);
    const after = proposeNextDue(payment.type, payment.dueDate, newDate, payment.recurrenceMonths);
    if (after === null || after === before || after === next.dueDate) return null;
    return after;
  };

  const save = async () => {
    if (locked.current) return;
    const result = validatePaymentDraft(tyres || costInService ? { ...draft, amountText: '' } : draft, today());
    if (!result.ok) {
      setErrors(result.errors);
      notifyCheckData(...Object.values(result.errors));
      return;
    }
    let written = false;
    locked.current = true;
    setSaving(true);
    try {
      let moveNext: { id: string; dueDate: IsoDate } | null = null;
      const newDue = movedNextDue(result.value.doneDate);
      if (next && newDue) {
        const yes = await confirm(
          'Spostare anche la prossima scadenza?',
          `Con la nuova data, la prossima «${deadlineTitle(next)}» sarebbe ${withArticle('il', newDue)}` +
            (next.dueDate ? ` invece ${withArticle('del', next.dueDate)}.` : '.'),
          { confirmLabel: 'Sì, spostala', cancelLabel: 'No' },
        );
        if (yes) moveNext = { id: next.id, dueDate: newDue };
      }
      await updatePayment(db, payment.id, result.value, moveNext);
      written = true;
      await refresh();
      allowExit();
      router.back();
      toast(moveNext ? `Modifiche salvate. Prossima: ${formatDate(moveNext.dueDate)}` : 'Modifiche salvate.');
    } catch (e) {
      notify('Salvataggio non riuscito', e instanceof Error ? e.message : String(e));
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
      <AppText variant="subtitle">
        {`${deadlineTitle(payment)}, ${doneVerb(payment.type).past.toLowerCase()} ${payment.doneDate ? withArticle('il', payment.doneDate) : 'il —'}`}
      </AppText>
      <Card style={{ gap: SPACING.lg }}>
        <DateField
          label={DONE_DATE_LABELS[payment.type]}
          required
          clearable={false}
          value={draft.doneDate}
          onChange={(v) => {
            setDirty(true);
            setDraft((prev) => ({ ...prev, doneDate: v }));
            setErrors((prev) => ({ ...prev, doneDate: undefined }));
          }}
          maximumDate={today()}
          error={errors.doneDate}
        />
        {tyres ? (
          <AppText variant="caption">Il costo delle gomme sta nell&apos;intervento con cui le hai montate.</AppText>
        ) : costInService ? (
          <AppText variant="caption">
            {payment.type === 'revisione'
              ? 'Il costo della revisione si segna nel suo intervento, negli Interventi.'
              : 'Il costo del collaudo si segna nel suo intervento, negli Interventi.'}
          </AppText>
        ) : (
          <TextField
            label={payment.type === 'assicurazione' || payment.type === 'bollo' ? 'Importo pagato (€)' : 'Costo (€)'}
            value={draft.amountText}
            onChangeText={(t) => {
              setDirty(true);
              setDraft((prev) => ({ ...prev, amountText: t }));
              setErrors((prev) => ({ ...prev, amountText: undefined }));
            }}
            error={errors.amountText}
            keyboardType="decimal-pad"
            placeholder="Es. 350,00"
            hint="Facoltativo. Conta nei costi."
          />
        )}
      </Card>
      <SaveButton label={saving ? 'Salvataggio…' : 'Salva'} onPress={save} disabled={saving} />
    </Screen>
  );
}
