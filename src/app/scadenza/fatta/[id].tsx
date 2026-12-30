/**
 * "Segna come pagata/fatta" (SPEC.md §6.2, S7; §7.4): data, importo e prossima scadenza proposta.
 * - Assicurazione, bollo, altro: scadenza precedente + ricorrenza (non la data di pagamento).
 * - Revisione: fine del mese, 24 mesi dopo la data in cui è stata fatta.
 * - Serbatoio GPL: 10 anni dopo la data del nuovo collaudo.
 * Il bollo propone anche l'importo dell'ultima volta (27/12/2026), modificabile.
 * La data proposta resta modificabile; cambiando la data sopra viene ricalcolata,
 * finché l'utente non la cambia a mano.
 * Dopo il salvataggio (v1.1, scelta dell'utente del 09/12/2026) un avviso dice la prossima scadenza
 * ("Pagata. Prossima: 31/01/2028"). Aperta dalla pagina della scadenza (`da=scadenza`) si passa alla
 * scadenza nuova, invece di tornare a quella appena chiusa; dall'elenco si torna all'elenco.
 * Revisione e serbatoio GPL (21/12/2026, P82): chiedono anche i km e creano l'intervento
 * «Revisione» (o «Collaudo serbatoio GPL») con il costo, che così conta una volta sola, negli interventi.
 */
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import { confirm, notify, notifyCheckData, toast } from '@/components/confirm';
import { useKmConflict } from '@/components/km-conflict';
import { DateField } from '@/components/date-field';
import { AppText, Card, SaveButton, Screen, TextField } from '@/components/ui';
import { getDeadline, listDeadlineHistory, markDeadlineDone } from '@/db/deadlines';
import { useDb } from '@/db/provider';
import { checkServiceKm, markDoneWithService } from '@/db/services';
import { today, type IsoDate } from '@/domain/clock';
import {
  deadlineTitle,
  DONE_DATE_LABELS,
  doneVerb,
  lastBolloAmount,
  validateDoneDraft,
  validateDoneKm,
  type AdminDeadline,
  type DoneDraft,
} from '@/domain/deadline';
import { formatDate, withArticle } from '@/domain/format';
import { CHECK_KM, conflictText, suspiciousKmText } from '@/domain/odometer';
import { isDeadlineJobCategory } from '@/domain/service';
import { isTyreType, monthsText, proposeNextDue } from '@/domain/schedule';
import { useAppState } from '@/state/app-state';
import { SPACING } from '@/theme/colors';
import { allowExit, useUnsavedGuard } from '@/components/unsaved';
import { openNextOnReturn } from '@/state/next-deadline';

export default function MarkDoneScreen() {
  const { id, da } = useLocalSearchParams<{ id: string; da?: string }>();
  const db = useDb();
  const { refresh } = useAppState();
  const [deadline, setDeadline] = useState<AdminDeadline | null>(null);
  const showKmConflict = useKmConflict(deadline?.vehicleId ?? null);
  const [missing, setMissing] = useState(false);
  const [draft, setDraft] = useState<DoneDraft>({ doneDate: null, amountText: '', nextDueDate: null });
  const [nextTouched, setNextTouched] = useState(false);
  // Revisione e serbatoio GPL: i km per l'intervento che si crea insieme (P82).
  const [kmText, setKmText] = useState('');
  const [kmError, setKmError] = useState<string | undefined>(undefined);
  // Bollo: l'importo dell'ultima volta, già scritto nel campo.
  const [proposed, setProposed] = useState<string | null>(null);
  const [errors, setErrors] = useState<Partial<Record<keyof DoneDraft, string>>>({});
  const [saving, setSaving] = useState(false);
  // `saving` cambia solo al prossimo disegno: due tocchi ravvicinati passerebbero entrambi.
  const locked = useRef(false);
  // "Uscire senza salvare?" se l'utente ha scritto qualcosa (v1.1).
  const [dirty, setDirty] = useState(false);
  useUnsavedGuard(dirty);

  useEffect(() => {
    let active = true;
    getDeadline(db, id).then(async (found) => {
      if (!active) return;
      if (!found || found.status !== 'aperta') {
        setMissing(true);
        return;
      }
      const last = found.type === 'bollo' ? lastBolloAmount(await listDeadlineHistory(db, found).catch(() => [])) : null;
      if (!active) return;
      const day = today();
      setProposed(last);
      setDeadline(found);
      setDraft({
        doneDate: day,
        amountText: last ?? '',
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
  const withService = isDeadlineJobCategory(deadline.type);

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
    if (locked.current) return;
    const result = validateDoneDraft(draft, { type: deadline.type, today: today() });
    const km = withService ? validateDoneKm(kmText) : null;
    if (!result.ok || (km && !km.ok)) {
      setErrors(result.ok ? {} : result.errors);
      setKmError(km && !km.ok ? km.error : undefined);
      notifyCheckData(...Object.values(result.ok ? {} : result.errors), km && !km.ok ? km.error : undefined);
      return;
    }
    let written = false;
    locked.current = true;
    setSaving(true);
    try {
      let nextId: string | null;
      if (km?.ok && isDeadlineJobCategory(deadline.type)) {
        // Gli stessi controlli dei km del modulo dell'intervento.
        const check = await checkServiceKm(db, deadline.vehicleId, { date: result.value.doneDate, km: km.km }, null, today());
        if (!check.ok) {
          setKmError(conflictText(check));
          void showKmConflict(check);
          return;
        }
        if (check.suspicious) {
          const proceed = await confirm(
            'Sei sicuro dei km?',
            suspiciousKmText(km.km, check.suspicious),
            { confirmLabel: 'Sì, sono giusti', cancelLabel: 'Correggi', tone: 'warning', preferCancel: true },
          );
          if (!proceed) {
            setKmError(CHECK_KM);
            return;
          }
        }
        nextId = await markDoneWithService(
          db,
          { id: deadline.id, vehicleId: deadline.vehicleId, type: deadline.type },
          {
            doneDate: result.value.doneDate,
            km: km.km,
            kmConfirmed: check.suspicious !== null,
            costCents: result.value.amountCents,
            nextDueDate: result.value.nextDueDate,
          },
        );
        written = true;
      } else {
        nextId = await markDeadlineDone(db, deadline.id, result.value);
        written = true;
      }
      await refresh();
      allowExit();
      // Dalla pagina della scadenza: tornandoci, al suo posto si vede quella nuova (state/next-deadline.ts).
      if (da === 'scadenza' && nextId) openNextOnReturn(deadline.id, nextId);
      router.back();
      const next = result.value.nextDueDate;
      const saved = withService ? `${verb.past}, con l'intervento` : verb.past;
      toast(next ? `${saved}. Prossima: ${formatDate(next)}` : `${saved}.`);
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

  const nextHint =
    deadline.type === 'revisione'
      ? 'Entro la fine del mese, 2 anni dopo la revisione.'
      : deadline.type === 'serbatoio_gpl'
        ? '10 anni dopo il collaudo.'
        : isTyreType(deadline.type)
          ? `Lo stesso giorno dell'anno dopo${deadline.dueDate ? ` (prima era ${withArticle('il', deadline.dueDate)})` : ''}, anche se le monti prima.`
          : deadline.recurrenceMonths
          ? `La scadenza di prima${deadline.dueDate ? ` (${formatDate(deadline.dueDate)})` : ''} più ${monthsText(deadline.recurrenceMonths)}, non la data del pagamento.`
          : 'Lascia vuoto se non si ripete.';

  return (
    <Screen>
      {isTyreType(deadline.type) ? <Stack.Screen options={{ title: 'Gomme montate' }} /> : null}
      <AppText variant="subtitle">{`${deadlineTitle(deadline)}: ${verb.action.toLowerCase()}`}</AppText>
      <Card style={{ gap: SPACING.lg }}>
        <DateField
          label={DONE_DATE_LABELS[deadline.type]}
          required
          clearable={false}
          value={draft.doneDate}
          onChange={changeDoneDate}
          maximumDate={today()}
          error={errors.doneDate}
        />
        {withService ? (
          <TextField
            label="Km"
            required
            value={kmText}
            onChangeText={(t) => {
              setDirty(true);
              setKmText(t);
              setKmError(undefined);
            }}
            error={kmError}
            keyboardType="number-pad"
            placeholder="Es. 193000"
            hint={
              deadline.type === 'revisione'
                ? 'I km segnati sul foglio della revisione.'
                : 'I km segnati sul contachilometri il giorno del collaudo.'
            }
          />
        ) : null}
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
          hint={
            withService
              ? "Facoltativo. Conterà nei costi, con l'intervento."
              : proposed !== null && draft.amountText === proposed
                ? "L'ultimo importo che hai scritto. Cambialo se è diverso."
                : 'Facoltativo. Conterà nei costi.'
          }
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
      <SaveButton label={saving ? 'Salvataggio…' : 'Salva'} onPress={save} disabled={saving} />
    </Screen>
  );
}
