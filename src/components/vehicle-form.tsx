/**
 * Modulo del veicolo, usato per crearne uno nuovo (anche al primo avvio) e per modificarlo
 * (SPEC.md §4.1 fase 1, §5.3 tabella vehicles).
 *
 * - Alla creazione si può scegliere il modello "Fiat Grande Punto 1.4 8V GPL": precompila
 *   marca, modello e alimentazione; al salvataggio crea anche i 9 piani di manutenzione e le
 *   4 scadenze del modello (SPEC.md §5.5), tutti "da completare".
 * - I km sono obbligatori alla creazione; in modifica si possono correggere solo finché
 *   il veicolo ha la sola lettura iniziale.
 * - Targa già usata da un altro veicolo: avviso, ma il salvataggio è consentito.
 */
import { useState } from 'react';
import { View } from 'react-native';

import { today } from '@/domain/clock';
import { formatDate, formatKm } from '@/domain/format';
import { FIAT_GRANDE_PUNTO_GPL, VEHICLE_TEMPLATES } from '@/domain/templates';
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
import { createVehicle, findVehiclesWithPlate, updateVehicleAndInitialKm } from '@/db/vehicles';
import { SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

import { confirm, notify } from './confirm';
import { DateField } from './date-field';
import { AppText, Button, Card, ChoiceField, TextField } from './ui';

type Props =
  | { mode: 'create'; onSaved: (id: string, info: { usedTemplate: boolean }) => void }
  | {
      mode: 'edit';
      vehicle: Vehicle;
      /** Km della lettura iniziale se ancora correggibili, altrimenti null. */
      editableKm: number | null;
      currentKm: { km: number; date: string } | null;
      onSaved: (id: string) => void;
    };

const NO_TEMPLATE = 'nessuno';
const TEMPLATE_OPTIONS = [
  ...VEHICLE_TEMPLATES.map((t) => ({ value: t.key, label: t.label })),
  { value: NO_TEMPLATE, label: 'Nessun modello' },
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
  };
}

export function VehicleForm(props: Props) {
  const db = useDb();
  const palette = usePalette();
  const [draft, setDraft] = useState<VehicleDraft>(() => initialDraft(props));
  const [templateKey, setTemplateKey] = useState<string>(NO_TEMPLATE);
  const [errors, setErrors] = useState<Partial<Record<VehicleField, string>>>({});
  const [saving, setSaving] = useState(false);

  const kmEditable = props.mode === 'create' || props.editableKm !== null;

  const update = <K extends VehicleField>(field: K, value: VehicleDraft[K]) => {
    setDraft((prev) => ({ ...prev, [field]: value }));
    setErrors((prev) => ({ ...prev, [field]: undefined }));
  };

  const chooseTemplate = (key: string) => {
    setTemplateKey(key);
    const template = VEHICLE_TEMPLATES.find((t) => t.key === key);
    if (template) {
      setDraft((prev) => ({
        ...prev,
        name: prev.name || 'Grande Punto',
        make: template.vehicle.make,
        model: template.vehicle.model,
        fuelType: template.vehicle.fuelType,
      }));
      setErrors({});
    }
  };

  const save = async () => {
    if (saving) return;
    const result = validateVehicleDraft(draft, { requireKm: kmEditable, today: today() });
    if (!result.ok) {
      setErrors(result.errors);
      notify('Controlla i dati', 'Alcuni campi non sono validi: sono segnati in rosso.');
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
            { confirmLabel: 'Salva comunque' },
          );
          if (!proceed) return;
        }
      }

      if (props.mode === 'create') {
        const id = await createVehicle(db, result.value, {
          initialKm: result.km ?? 0,
          today: today(),
          templateKey: templateKey === NO_TEMPLATE ? null : templateKey,
        });
        props.onSaved(id, { usedTemplate: templateKey !== NO_TEMPLATE });
      } else {
        await updateVehicleAndInitialKm(
          db,
          props.vehicle.id,
          result.value,
          props.editableKm !== null ? result.km : null,
          today(),
        );
        props.onSaved(props.vehicle.id);
      }
    } catch (error) {
      notify('Salvataggio non riuscito', error instanceof Error ? error.message : String(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={{ gap: SPACING.lg }}>
      {props.mode === 'create' ? (
        <Card>
          <ChoiceField
            label="Modello predefinito"
            options={TEMPLATE_OPTIONS}
            value={templateKey}
            onChange={chooseTemplate}
            hint={
              templateKey === FIAT_GRANDE_PUNTO_GPL.key
                ? `Compila marca, modello e alimentazione e crea ${FIAT_GRANDE_PUNTO_GPL.plans.length} piani di manutenzione e le scadenze di assicurazione, bollo, revisione e serbatoio GPL. Dopo ti chiedo quando sono stati fatti l'ultima volta.`
                : 'Con un modello, marca, modello e piani di manutenzione sono già pronti.'
            }
          />
        </Card>
      ) : null}

      <Card style={{ gap: SPACING.lg }}>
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
          hint={draft.fuelType === 'altro' ? 'Per metano ed elettrico il registro dei rifornimenti non è disponibile nella v1.0.' : undefined}
        />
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
          hint="Facoltativa, ma serve per proporre la data della revisione."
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

      <Button label={saving ? 'Salvataggio…' : 'Salva'} icon="check" onPress={save} disabled={saving} />
    </View>
  );
}
