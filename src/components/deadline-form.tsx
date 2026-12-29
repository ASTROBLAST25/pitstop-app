/**
 * Modulo della scadenza amministrativa (SPEC.md §6.2, S7; §7.4).
 * - Data vuota = "da completare".
 * - Serbatoio GPL: si inserisce la data di installazione o collaudo; la scadenza è 10 anni dopo.
 * - Ricorrenza modificabile solo per l'assicurazione (scelta: ogni anno, 6 mesi, 3 mesi, ogni mese) e per "altro".
 *   Rata mensile: preavviso di 7 giorni invece di 30 (§7.4).
 * - Salvare dal modulo conferma la data: non è più "stimata".
 * - «Altro»: l'icona accanto al nome si cambia toccandola (P122); senza una scelta resta il calendario.
 * - "Cambio gomme" (solo in creazione) apre la domanda "Che gomme usi?" (tyre-form.tsx).
 */
import { useRef, useState } from 'react';
import { View } from 'react-native';

import { createDeadline, updateDeadline } from '@/db/deadlines';
import { useDb } from '@/db/provider';
import { today, type IsoDate } from '@/domain/clock';
import {
  newDeadlineTypes,
  recurrenceEditable,
  validateDeadlineDraft,
  type AdminDeadline,
  type DeadlineDraft,
  type DeadlineField,
  type DeadlineInput,
} from '@/domain/deadline';
import { withArticle } from '@/domain/format';
import type { FuelType } from '@/domain/vehicle';
import {
  ADMIN_DEFAULT_RECURRENCE,
  ADMIN_LABELS,
  gplTankDue,
  gplTankTestDate,
  insuranceRecurrenceOptions,
  proposeRevision,
  SHORT_DAYS_WARNING,
  isTyreType,
  SHORT_RECURRENCE_MAX_MONTHS,
  TYRE_TYPES,
  type AdminType,
} from '@/domain/schedule';
import { ADMIN_ICONS, adminColor } from '@/theme/accents';
import { SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

import { notify, notifyCheckData } from './confirm';
import { DateField } from './date-field';
import { IconChoice, useIconChoice } from './icon-choice';
import { TYRE_DATE_HINTS, TYRE_NOTES_PLACEHOLDER, TyreSection } from './tyre-form';
import { AppText, Card, ChoiceField, SaveButton, TextField } from './ui';
import { allowExit, useUnsavedGuard } from './unsaved';

type Props =
  | {
      mode: 'create';
      vehicleId: string;
      /** Tipi che hanno già una scadenza aperta (non si possono aggiungere di nuovo). */
      openTypes: AdminType[];
      /** Il serbatoio GPL si propone solo per le auto a benzina + GPL. */
      fuelType: FuelType;
      registrationDate: IsoDate | null;
      /** Il tipo già scelto in «+ Nuova scadenza»: il modulo non chiede più il tipo. */
      initialType?: AdminType | 'cambio_gomme' | null;
      onSaved: (id: string) => void;
    }
  | { mode: 'edit'; deadline: AdminDeadline; onSaved: (id: string) => void };

/** Voce "Cambio gomme" della scelta del tipo: crea insieme i promemoria delle invernali e delle estive. */
const TYRE_CHOICE = 'cambio_gomme';
type TypeChoice = AdminType | typeof TYRE_CHOICE;

const DATE_HINTS: Record<AdminType, string> = {
  assicurazione: 'Il giorno in cui scade la polizza, o la prossima rata se paghi a rate.',
  bollo: 'La data «entro il» per pagare, come indicata dalla tua Regione.',
  revisione: 'Entro la fine del mese indicato sul libretto (es. 31/03/2027).',
  serbatoio_gpl: 'La trovi sul libretto o sulla targhetta del serbatoio. Il serbatoio vale 10 anni.',
  gomme_invernali: TYRE_DATE_HINTS.gomme_invernali,
  gomme_estive: TYRE_DATE_HINTS.gomme_estive,
  // Per «Altro» basta la frase comune («Se non la sai ancora…»), come in «Altro…» (21/12/2026).
  altro: '',
};

/** Note: l'esempio della polizza solo per l'assicurazione (prima compariva anche negli abbonamenti, 21/12/2026). */
function notesPlaceholder(type: AdminType): string {
  if (isTyreType(type)) return TYRE_NOTES_PLACEHOLDER;
  return type === 'assicurazione' ? 'Es. compagnia, numero di polizza…' : 'Facoltativo';
}

/** Il modulo appena scelto un tipo: la ricorrenza predefinita e, per la revisione, la data proposta. */
function draftForType(
  prev: DeadlineDraft,
  type: AdminType,
  registrationDate: IsoDate | null,
): { draft: DeadlineDraft; proposed: boolean } {
  const recurrence = ADMIN_DEFAULT_RECURRENCE[type];
  let date = prev.date;
  let proposed = false;
  // Revisione: si propone la data calcolata dall'immatricolazione, da controllare.
  if (type === 'revisione' && date === null && registrationDate) {
    date = proposeRevision(registrationDate, today());
    proposed = true;
  }
  return { draft: { ...prev, type, date, recurrenceText: recurrence !== null ? String(recurrence) : '' }, proposed };
}

const EMPTY_DRAFT: DeadlineDraft = { type: null, title: '', date: null, recurrenceText: '', notes: '' };

/** Il tipo arrivato da «+ Nuova scadenza», se è uno di quelli che si possono ancora aggiungere. */
function startType(props: Props): TypeChoice | null {
  if (props.mode !== 'create' || !props.initialType) return null;
  if (props.initialType === TYRE_CHOICE) return TYRE_TYPES.some((t) => !props.openTypes.includes(t)) ? TYRE_CHOICE : null;
  return newDeadlineTypes(props.openTypes, props.fuelType).includes(props.initialType) ? props.initialType : null;
}

function initialState(props: Props): { draft: DeadlineDraft; proposed: boolean } {
  if (props.mode === 'create') {
    const start = startType(props);
    if (start === null || start === TYRE_CHOICE) return { draft: EMPTY_DRAFT, proposed: false };
    return draftForType(EMPTY_DRAFT, start, props.registrationDate);
  }
  return { draft: initialDraft(props), proposed: false };
}

function initialDraft(props: Props): DeadlineDraft {
  if (props.mode === 'create') return EMPTY_DRAFT;
  const d = props.deadline;
  return {
    type: d.type,
    title: d.title ?? '',
    date: d.dueDate === null ? null : d.type === 'serbatoio_gpl' ? gplTankTestDate(d.dueDate) : d.dueDate,
    recurrenceText: d.recurrenceMonths !== null ? String(d.recurrenceMonths) : '',
    notes: d.notes ?? '',
  };
}

export function DeadlineForm(props: Props) {
  const db = useDb();
  const palette = usePalette();
  const [initial] = useState(() => initialState(props));
  const [draft, setDraft] = useState<DeadlineDraft>(initial.draft);
  const [errors, setErrors] = useState<Partial<Record<DeadlineField, string>>>({});
  const [saving, setSaving] = useState(false);
  // `saving` cambia solo al prossimo disegno: due tocchi ravvicinati passerebbero entrambi.
  const locked = useRef(false);
  const [dirty, setDirty] = useState(false);
  useUnsavedGuard(dirty);
  const [proposed, setProposed] = useState(initial.proposed);
  const [tyresChosen, setTyresChosen] = useState(() => startType(props) === TYRE_CHOICE);

  const iconChoice = useIconChoice({
    saved: props.mode === 'edit' ? props.deadline.icon : null,
    start: ADMIN_ICONS.altro,
    color: adminColor('altro', palette),
    owner: 'scadenza',
    onPicked: () => setDirty(true),
  });

  const update = <K extends DeadlineField>(field: K, value: DeadlineDraft[K]) => {
    setDirty(true);
    setDraft((prev) => ({ ...prev, [field]: value }));
    setErrors((prev) => ({ ...prev, [field]: undefined }));
  };

  const chooseType = (choice: TypeChoice) => {
    setDirty(true);
    if (choice === TYRE_CHOICE) {
      setTyresChosen(true);
      setProposed(false);
      setDraft((prev) => ({ ...prev, type: null }));
      setErrors({});
      return;
    }
    setTyresChosen(false);
    const next = draftForType(draft, choice, props.mode === 'create' ? props.registrationDate : null);
    setProposed(next.proposed);
    setDraft(next.draft);
    setErrors({});
  };

  const save = async () => {
    if (locked.current) return;
    const result = validateDeadlineDraft(draft, { today: today() });
    if (!result.ok) {
      setErrors(result.errors);
      notifyCheckData(...Object.values(result.errors));
      return;
    }
    const input: DeadlineInput = result.value.type === 'altro' ? { ...result.value, icon: iconChoice.toStore } : result.value;
    let written = false;
    locked.current = true;
    setSaving(true);
    try {
      if (props.mode === 'create') {
        const newId = await createDeadline(db, props.vehicleId, input);
        written = true;
        allowExit();
        setDirty(false);
        props.onSaved(newId);
      } else {
        await updateDeadline(db, props.deadline.id, input);
        written = true;
        allowExit();
        setDirty(false);
        props.onSaved(props.deadline.id);
      }
    } catch (error) {
      notify('Salvataggio non riuscito', error instanceof Error ? error.message : String(error));
    } finally {
      // Scritto: resta spento finché la pagina non si chiude, o un altro tocco farebbe un doppione.
      if (!written) {
        locked.current = false;
        setSaving(false);
      }
    }
  };

  const openTypes = props.mode === 'create' ? props.openTypes : [];
  const missingTyres = TYRE_TYPES.filter((t) => !openTypes.includes(t));
  const typeOptions: { value: TypeChoice; label: string }[] =
    props.mode === 'create'
      ? newDeadlineTypes(openTypes, props.fuelType).map((t) => ({ value: t, label: ADMIN_LABELS[t] }))
      : [];
  // "Cambio gomme" prima di "Altro", finché manca almeno uno dei due promemoria.
  if (missingTyres.length > 0) typeOptions.splice(typeOptions.length - 1, 0, { value: TYRE_CHOICE, label: 'Cambio gomme' });
  const type = draft.type;
  const isGpl = type === 'serbatoio_gpl';

  // Arrivando da «+ Nuova scadenza» il tipo è già scelto: niente scelta ripetuta (17/12/2026).
  const typeField =
    props.mode === 'create' && startType(props) === null ? (
      <ChoiceField<TypeChoice>
        label="Tipo"
        required
        options={typeOptions}
        value={tyresChosen ? TYRE_CHOICE : type}
        onChange={chooseType}
        error={errors.type}
        hint={
          props.openTypes.length > 0
            ? 'Mancano i tipi che hanno già una scadenza aperta: per cambiarne la data, aprila dalla scheda Scadenze.'
            : undefined
        }
      />
    ) : null;

  if (props.mode === 'create' && tyresChosen) {
    return (
      <View style={{ gap: SPACING.lg }}>
        {typeField ? <Card style={{ gap: SPACING.lg }}>{typeField}</Card> : null}
        <TyreSection vehicleId={props.vehicleId} missing={missingTyres} onSaved={props.onSaved} />
      </View>
    );
  }

  return (
    <View style={{ gap: SPACING.lg }}>
      <Card style={{ gap: SPACING.lg }}>
        {typeField}
        {type === 'altro' ? (
          <IconChoice choice={iconChoice}>
            <TextField
              label="Che cos'è"
              required
              value={draft.title}
              onChangeText={(t) => update('title', t)}
              error={errors.title}
              placeholder="Es. Abbonamento autostrada"
              maxLength={60}
            />
          </IconChoice>
        ) : null}
        {type ? (
          <DateField
            label={isGpl ? 'Data di installazione o collaudo' : isTyreType(type) ? 'Da montare entro il' : type === 'altro' ? 'Data' : 'Data di scadenza'}
            value={draft.date}
            onChange={(v) => {
              setProposed(false);
              update('date', v);
            }}
            maximumDate={isGpl ? today() : undefined}
            error={errors.date}
            hint={
              proposed
                ? "Data calcolata dall'immatricolazione: controllala sul libretto."
                : isGpl && draft.date
                  ? `Il serbatoio scade ${withArticle('il', gplTankDue(draft.date))}. ${DATE_HINTS.serbatoio_gpl}`
                  : isTyreType(type)
                    ? DATE_HINTS[type]
                    : type === 'altro'
                      ? 'Se non la sai ancora, lascia vuoto: resta «da completare».'
                      : `${DATE_HINTS[type]} Se non la sai, lascia vuoto: resta «da completare».`
            }
          />
        ) : null}
        {type === 'assicurazione' ? (
          <ChoiceField<string>
            label="Si paga"
            options={insuranceRecurrenceOptions(draft.recurrenceText)}
            value={draft.recurrenceText || null}
            onChange={(v) => update('recurrenceText', v)}
            error={errors.recurrenceText}
            hint={
              Number(draft.recurrenceText) > 0 && Number(draft.recurrenceText) <= SHORT_RECURRENCE_MAX_MONTHS
                ? `A rate: l'avviso arriva ${SHORT_DAYS_WARNING} giorni prima di ogni rata. Quando la paghi, tocca «Segna come pagata» e l'app propone la data della rata dopo.`
                : 'Di solito ogni anno; alcune polizze si pagano a rate.'
            }
          />
        ) : type && recurrenceEditable(type) ? (
          <TextField
            label={type === 'altro' ? 'Si ripete ogni quanti mesi' : 'Si rinnova ogni quanti mesi'}
            value={draft.recurrenceText}
            onChangeText={(t) => update('recurrenceText', t)}
            error={errors.recurrenceText}
            keyboardType="number-pad"
            placeholder="Facoltativo"
            hint="Lascia vuoto se non si ripete."
          />
        ) : null}
        {props.mode === 'edit' && props.deadline.isEstimated ? (
          <AppText variant="caption">Salvando, la data viene confermata e non è più una stima.</AppText>
        ) : null}
      </Card>

      {type ? (
        <Card>
          <TextField
            label="Note"
            value={draft.notes}
            onChangeText={(t) => update('notes', t)}
            error={errors.notes}
            multiline
            maxLength={1000}
            placeholder={notesPlaceholder(type)}
          />
        </Card>
      ) : null}

      <SaveButton label={saving ? 'Salvataggio…' : 'Salva'} onPress={save} disabled={saving || !type} />
    </View>
  );
}
