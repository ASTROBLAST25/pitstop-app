/**
 * Modulo del veicolo, usato per crearne uno nuovo (anche al primo avvio) e per modificarlo
 * (SPEC.md §4.1 fase 1, §5.3 tabella vehicles).
 *
 * - Distribuzione (cinghia, catena, non lo so) e, per il diesel, AdBlue (v1.1): servono a
 *   proporre i piani giusti.
 * - Alla creazione, scelta l'alimentazione, si vedono i piani proposti (SPEC.md §5.5), tutti
 *   spuntati: al salvataggio si creano quelli spuntati e le scadenze amministrative, tutti
 *   "da completare". I modelli Fiat e Kia non ci sono più (v1.1).
 * - In modifica, se cambiano alimentazione o parti, si propongono i piani che mancano.
 * - I km sono obbligatori alla creazione; in modifica si possono correggere solo finché
 *   il veicolo ha la sola lettura iniziale.
 * - Targa già usata da un altro veicolo: avviso, ma il salvataggio è consentito.
 * - Alla creazione, "L'auto è Nuova / Usata" (v1.1, SPEC P47): con "Nuova" serve l'immatricolazione e
 *   i piani partono da lì a 0 km; revisione e serbatoio GPL si calcolano (restano assicurazione e bollo).
 */
import { useState } from 'react';
import { View } from 'react-native';

import { addStandardPlansToVehicle, createVehicle, findVehiclesWithPlate, updateVehicleAndInitialKm } from '@/db/vehicles';
import { listPlans } from '@/db/plans';

import { today } from '@/domain/clock';
import { formatDate, formatKm } from '@/domain/format';
import { describeInterval } from '@/domain/plan';
import { missingStandardPlans, proposePlans, type StandardPlan, type TimingDrive } from '@/domain/standard-plans';
import {
  FUEL_LABELS,
  FUEL_TYPES,
  validateVehicleDraft,
  type FuelType,
  type Vehicle,
  type VehicleDraft,
  type VehicleField,
} from '@/domain/vehicle';
import { useDb } from '@/db/provider';
import { SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

import { confirm, notify } from './confirm';
import { DateField } from './date-field';
import { AppText, Button, Card, CheckRow, ChoiceField, TextField } from './ui';
import { allowExit, useUnsavedGuard } from './unsaved';

type Props =
  | { mode: 'create'; onSaved: (id: string, info: { needsSetup: boolean }) => void }
  | {
      mode: 'edit';
      vehicle: Vehicle;
      /** Km della lettura iniziale se ancora correggibili, altrimenti null. */
      editableKm: number | null;
      currentKm: { km: number; date: string } | null;
      onSaved: (id: string) => void;
    };

const TIMING_OPTIONS: { value: TimingDrive | 'non_so'; label: string }[] = [
  { value: 'cinghia', label: 'Cinghia' },
  { value: 'catena', label: 'Catena' },
  { value: 'non_so', label: 'Non lo so' },
];
const ADBLUE_OPTIONS: { value: 'si' | 'no'; label: string }[] = [
  { value: 'si', label: 'Sì' },
  { value: 'no', label: 'No' },
];
type Condition = 'nuova' | 'usata';
const CONDITION_OPTIONS: { value: Condition; label: string }[] = [
  { value: 'nuova', label: 'Nuova' },
  { value: 'usata', label: 'Usata' },
];
const FUEL_OPTIONS = FUEL_TYPES.map((value) => ({ value, label: FUEL_LABELS[value] }));

function initialDraft(props: Props): VehicleDraft {
  if (props.mode === 'create') {
    return {
      name: '',
      make: '',
      model: '',
      yearText: '',
      fuelType: null,
      plateText: '',
      registrationDate: null,
      notes: '',
      kmText: '',
      timingDrive: 'non_so',
      hasAdblue: false,
    };
  }
  const v = props.vehicle;
  return {
    name: v.name,
    make: v.make,
    model: v.model,
    yearText: v.year ? String(v.year) : '',
    fuelType: v.fuelType,
    plateText: v.plate ?? '',
    registrationDate: v.registrationDate,
    notes: v.notes ?? '',
    kmText: props.editableKm !== null ? String(props.editableKm) : '',
    timingDrive: v.timingDrive ?? 'non_so',
    hasAdblue: v.hasAdblue,
  };
}

export function VehicleForm(props: Props) {
  const db = useDb();
  const palette = usePalette();
  const [draft, setDraft] = useState<VehicleDraft>(() => initialDraft(props));
  // Piani proposti a cui l'utente ha tolto la spunta (alla creazione).
  const [unticked, setUnticked] = useState<ReadonlySet<string>>(new Set());
  const [errors, setErrors] = useState<Partial<Record<VehicleField, string>>>({});
  // Solo alla creazione: nuova o usata (nessuna scelta già fatta).
  const [condition, setCondition] = useState<Condition | null>(null);
  const [conditionError, setConditionError] = useState<string | undefined>();
  const isNew = props.mode === 'create' && condition === 'nuova';
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  useUnsavedGuard(dirty);

  const kmEditable = props.mode === 'create' || props.editableKm !== null;

  const update = <K extends VehicleField>(field: K, value: VehicleDraft[K]) => {
    setDirty(true);
    setDraft((prev) => ({ ...prev, [field]: value }));
    setErrors((prev) => ({ ...prev, [field]: undefined }));
  };

  const proposed = props.mode === 'create' ? proposePlans(draft.fuelType, partsOf(draft)) : [];
  const togglePlan = (key: string) =>
    setUnticked((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const save = async () => {
    if (saving) return;
    const result = validateVehicleDraft(draft, { requireKm: kmEditable, today: today() });
    const missingCondition = props.mode === 'create' && condition === null;
    const missingRegistration = isNew && draft.registrationDate === null;
    if (!result.ok || missingCondition || missingRegistration) {
      setErrors({
        ...(result.ok ? {} : result.errors),
        ...(missingRegistration ? { registrationDate: "Per un'auto nuova serve: da qui partono le manutenzioni." } : {}),
      });
      setConditionError(missingCondition ? 'Scegli se è nuova o usata.' : undefined);
      notify('Controlla i dati', 'Alcuni campi non sono validi: sono segnati in rosso.', 'warning');
      return;
    }
    setSaving(true);
    try {
      const excludeId = props.mode === 'edit' ? props.vehicle.id : null;
      if (result.value.plate) {
        const same = await findVehiclesWithPlate(db, result.value.plate, excludeId);
        if (same.length > 0) {
          const proceed = await confirm(
            'Targa già presente',
            `Anche il veicolo "${same[0].name}" ha la targa ${result.value.plate}. Vuoi salvare comunque?`,
            { confirmLabel: 'Salva comunque', tone: 'warning' },
          );
          if (!proceed) return;
        }
      }

      if (props.mode === 'create') {
        const planKeys = proposePlans(result.value.fuelType, result.value)
          .map((p) => p.key)
          .filter((key) => !unticked.has(key));
        const id = await createVehicle(db, result.value, {
          initialKm: result.km ?? 0,
          today: today(),
          planKeys,
          isNew,
        });
        // Le scadenze si creano sempre, anche senza piani: si passa sempre da "Configura".
        allowExit();
        setDirty(false);
        props.onSaved(id, { needsSetup: true });
      } else {
        const before = props.vehicle;
        await updateVehicleAndInitialKm(
          db,
          props.vehicle.id,
          result.value,
          props.editableKm !== null ? result.km : null,
          today(),
        );
        const partsChanged =
          before.fuelType !== result.value.fuelType ||
          before.timingDrive !== result.value.timingDrive ||
          before.hasAdblue !== result.value.hasAdblue;
        if (partsChanged) await offerMissingPlans(props.vehicle.id, result.value.fuelType, result.value);
        allowExit();
        setDirty(false);
        props.onSaved(props.vehicle.id);
      }
    } catch (error) {
      notify('Salvataggio non riuscito', error instanceof Error ? error.message : String(error));
    } finally {
      setSaving(false);
    }
  };

  /** Dopo un cambio di alimentazione o di parti: chiede se aggiungere i piani che mancano. */
  const offerMissingPlans = async (vehicleId: string, fuel: FuelType, parts: { timingDrive: TimingDrive | null; hasAdblue: boolean }) => {
    const existing = await listPlans(db, vehicleId);
    const missing = missingStandardPlans(
      fuel,
      parts,
      existing.map((p) => p.templateItemKey),
    );
    if (missing.length === 0) return;
    const add = await confirm(
      'Aggiungere le manutenzioni che mancano?',
      `Per un'auto ${FUEL_LABELS[fuel].toLowerCase().replace('gpl', 'GPL')} ti propongo anche: ${missing.map((p) => p.name).join(', ')}. ` +
        "Le manutenzioni che non servono più restano: se vuoi, eliminale da Scadenze. Quelle nuove sono da completare con l'ultima volta che sono state fatte.",
      { confirmLabel: 'Aggiungi' },
    );
    if (!add) return;
    await addStandardPlansToVehicle(
      db,
      vehicleId,
      missing.map((p) => p.key),
      today(),
    );
  };

  return (
    <View style={{ gap: SPACING.lg }}>
      <Card style={{ gap: SPACING.lg }}>
        {props.mode === 'create' ? (
          <ChoiceField<Condition>
            label="L'auto è"
            required
            options={CONDITION_OPTIONS}
            value={condition}
            onChange={(v) => {
              setDirty(true);
              setCondition(v);
              setConditionError(undefined);
              if (v === 'usata') setErrors((prev) => ({ ...prev, registrationDate: undefined }));
            }}
            error={conditionError}
            hint={
              condition === 'nuova'
                ? 'Mai fatto il tagliando: le manutenzioni partono dalla data di immatricolazione, a 0 km.'
                : condition === 'usata'
                  ? "Dopo ti chiedo quando hai fatto l'ultimo tagliando."
                  : undefined
            }
          />
        ) : null}
        <TextField
          label="Nome breve"
          required
          value={draft.name}
          onChangeText={(t) => update('name', t)}
          error={errors.name}
          placeholder="Es. Punto"
          maxLength={40}
        />
        <TextField label="Marca" required value={draft.make} onChangeText={(t) => update('make', t)} error={errors.make} autoCapitalize="words" />
        <TextField label="Modello" required value={draft.model} onChangeText={(t) => update('model', t)} error={errors.model} autoCapitalize="words" />
        <TextField
          label="Anno"
          value={draft.yearText}
          onChangeText={(t) => update('yearText', t)}
          error={errors.yearText}
          keyboardType="number-pad"
          maxLength={4}
          placeholder="Es. 2011"
        />
        <ChoiceField<FuelType>
          label="Alimentazione"
          required
          options={FUEL_OPTIONS}
          value={draft.fuelType}
          onChange={(v) => update('fuelType', v)}
          error={errors.fuelType}
          hint={draft.fuelType === 'altro' ? 'Per metano ed elettrico il registro dei rifornimenti non è disponibile.' : undefined}
        />
        <ChoiceField<TimingDrive | 'non_so'>
          label="Distribuzione"
          options={TIMING_OPTIONS}
          value={draft.timingDrive}
          onChange={(v) => update('timingDrive', v)}
          hint="La cinghia va cambiata ogni tanto, la catena di solito no. Se non lo sai, ti propongo la manutenzione della cinghia: la elimini quando lo scopri."
        />
        {draft.fuelType === 'diesel' ? (
          <ChoiceField<'si' | 'no'>
            label="Ha l'AdBlue?"
            options={ADBLUE_OPTIONS}
            value={draft.hasAdblue ? 'si' : 'no'}
            onChange={(v) => update('hasAdblue', v === 'si')}
            hint="Lo capisci dal tappo blu accanto a quello del gasolio."
          />
        ) : null}
        <TextField
          label="Targa"
          value={draft.plateText}
          onChangeText={(t) => update('plateText', t)}
          error={errors.plateText}
          autoCapitalize="characters"
          maxLength={12}
          hint="Facoltativa. Viene salvata in maiuscolo, senza spazi."
        />
        <DateField
          label="Data di immatricolazione"
          value={draft.registrationDate}
          onChange={(v) => update('registrationDate', v)}
          maximumDate={today()}
          error={errors.registrationDate}
          required={isNew}
          hint={
            isNew
              ? 'Da qui partono tagliando, revisione (dopo 4 anni) e le altre manutenzioni.'
              : 'Facoltativa, ma serve per proporre la data della revisione.'
          }
        />
        {kmEditable ? (
          <TextField
            label={props.mode === 'create' ? 'Km attuali' : 'Km iniziali'}
            required
            value={draft.kmText}
            onChangeText={(t) => update('kmText', t)}
            error={errors.kmText}
            keyboardType="number-pad"
            placeholder="Es. 193000"
            hint={
              props.mode === 'create'
                ? 'Quelli che leggi ora sul contachilometri.'
                : 'Si possono correggere finché non registri altri km.'
            }
          />
        ) : props.mode === 'edit' && props.currentKm ? (
          <View style={{ gap: SPACING.xs }}>
            <AppText variant="label">Km attuali</AppText>
            <AppText>{`${formatKm(props.currentKm.km)} (dato del ${formatDate(props.currentKm.date)})`}</AppText>
            <AppText variant="caption" color={palette.textSecondary}>
              Si aggiornano con interventi, rifornimenti o «Aggiorna km».
            </AppText>
          </View>
        ) : null}
        <TextField
          label="Note"
          value={draft.notes}
          onChangeText={(t) => update('notes', t)}
          error={errors.notes}
          multiline
          maxLength={500}
        />
      </Card>

      {props.mode === 'create' && proposed.length > 0 ? (
        <ProposedPlans
          plans={proposed}
          unticked={unticked}
          onToggle={togglePlan}
          fuelLabel={FUEL_LABELS[draft.fuelType as FuelType]}
          isNew={isNew}
        />
      ) : null}

      <Button label={saving ? 'Salvataggio…' : 'Salva'} icon="check" onPress={save} disabled={saving} />
    </View>
  );
}

function partsOf(draft: VehicleDraft): { timingDrive: TimingDrive | null; hasAdblue: boolean } {
  return { timingDrive: draft.timingDrive === 'non_so' ? null : draft.timingDrive, hasAdblue: draft.fuelType === 'diesel' && draft.hasAdblue };
}

/** Piani proposti per l'alimentazione scelta, con le caselle (S0 e nuovo veicolo). */
function ProposedPlans({
  plans,
  unticked,
  onToggle,
  fuelLabel,
  isNew,
}: {
  plans: readonly StandardPlan[];
  unticked: ReadonlySet<string>;
  onToggle: (key: string) => void;
  fuelLabel: string;
  isNew: boolean;
}) {
  const ticked = plans.filter((p) => !unticked.has(p.key)).length;
  return (
    <Card style={{ gap: SPACING.sm }}>
      <AppText variant="subtitle">Manutenzioni</AppText>
      <AppText variant="caption">
        {`Quelli di solito previsti per un'auto ${fuelLabel.toLowerCase().replace('gpl', 'GPL')}. Togli la spunta a quelli che non vuoi: ` +
          (isNew ? "partono dalla data di immatricolazione. " : "dopo ti chiedo quando sono stati fatti l'ultima volta. ") +
          "Valori indicativi: confrontali col libretto, li puoi sempre cambiare."}
      </AppText>
      {plans.map((plan) => (
        <CheckRow
          key={plan.key}
          label={plan.name}
          subtitle={describeInterval(plan)}
          checked={!unticked.has(plan.key)}
          onToggle={() => onToggle(plan.key)}
        />
      ))}
      <AppText variant="caption">
        {`${ticked} manutenzioni su ${plans.length}, più le scadenze di assicurazione, bollo e revisione${plans.some((p) => p.key === 'filtro-gpl') ? ' e del serbatoio GPL' : ''}.`}
      </AppText>
    </Card>
  );
}
