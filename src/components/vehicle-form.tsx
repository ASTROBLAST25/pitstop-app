/**
 * Modulo del veicolo, usato per crearne uno nuovo (anche al primo avvio) e per modificarlo
 * (SPEC.md §4.1 fase 1, §5.3 tabella vehicles).
 *
 * - Distribuzione (cinghia, catena, non lo so) e, per il diesel, AdBlue (v1.1): servono a
 *   proporre i piani giusti.
 * - Alla creazione si creano le manutenzioni di base (tagliando, lavori a ogni tagliando, cinghia;
 *   SPEC P48) e le scadenze amministrative. Le facoltative si aggiungono poi da «+ Manutenzione».
 *   I modelli Fiat e Kia non ci sono più (v1.1).
 * - In modifica, se cambiano alimentazione o parti, si propongono le manutenzioni di base che mancano e di
 *   eliminare quelle che non servono più; mettendo il GPL la scadenza del serbatoio si aggiunge da sola.
 * - I km sono obbligatori alla creazione; in modifica si possono correggere solo finché
 *   il veicolo ha la sola lettura iniziale.
 * - Targa già usata da un altro veicolo: avviso, ma il salvataggio è consentito.
 * - Alla creazione, "L'auto è Nuova / Usata" (v1.1, SPEC P47): con "Nuova" serve l'immatricolazione e
 *   i piani partono da lì a 0 km; revisione e serbatoio GPL si calcolano (restano assicurazione e bollo).
 * - Alla creazione, in cima, la foto dell'auto (facoltativa, P93): si salva con «Salva», dopo l'auto.
 */
import { useRef, useState } from 'react';
import { View } from 'react-native';

import { addGplTankDeadline, addStandardPlansToVehicle, createVehicle, findVehiclesWithPlate, listVehicles, updateVehicleAndInitialKm } from '@/db/vehicles';
import { deleteDeadline, listOpenDeadlines } from '@/db/deadlines';
import { deletePlan, listPlans } from '@/db/plans';
import { mergeSnapshots, takeSnapshot } from '@/db/undo';

import { today } from '@/domain/clock';
import { formatKm, withArticle } from '@/domain/format';
import { basePlans, isBasePlan, missingStandardPlans, obsoletePlans, type TimingDrive } from '@/domain/standard-plans';
import {
  FUEL_LABELS,
  FUEL_TYPES,
  sameVehicleName,
  validateVehicleDraft,
  type FuelType,
  type Vehicle,
  type VehicleDraft,
  type VehicleField,
  forCarText,
} from '@/domain/vehicle';
import { useDb } from '@/db/provider';
import { useAppState } from '@/state/app-state';
import { SPACING } from '@/theme/colors';
import { saveVehiclePhoto } from '@/storage/vehicle-photo';
import { usePalette } from '@/theme/use-palette';

import { confirm, notify, notifyCheckData } from './confirm';
import { DateField } from './date-field';
import { AppText, Card, ChoiceField, SaveButton, TextField } from './ui';
import { offerUndo } from './undo';
import { allowExit, useUnsavedGuard } from './unsaved';
import { NewVehiclePhotoCard } from './vehicle-photo';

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

const TANK_ADDED =
  'Ho aggiunto la scadenza «Serbatoio GPL» (dura 10 anni): completala con la data di installazione o collaudo.';

const MISSING_REGISTRATION = "Per un'auto nuova serve la data di immatricolazione: da qui partono le scadenze.";

export function VehicleForm(props: Props) {
  const db = useDb();
  const { refresh } = useAppState();
  const palette = usePalette();
  const [draft, setDraft] = useState<VehicleDraft>(() => initialDraft(props));
  const [errors, setErrors] = useState<Partial<Record<VehicleField, string>>>({});
  // Solo alla creazione: nuova o usata (nessuna scelta già fatta).
  const [condition, setCondition] = useState<Condition | null>(null);
  const [conditionError, setConditionError] = useState<string | undefined>();
  const isNew = props.mode === 'create' && condition === 'nuova';
  // Solo alla creazione: foto scelta, da salvare quando c'è l'auto.
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // `saving` cambia solo al prossimo disegno: due tocchi ravvicinati passerebbero entrambi.
  const locked = useRef(false);
  const [dirty, setDirty] = useState(false);
  useUnsavedGuard(dirty);

  const kmEditable = props.mode === 'create' || props.editableKm !== null;

  const update = <K extends VehicleField>(field: K, value: VehicleDraft[K]) => {
    setDirty(true);
    setDraft((prev) => ({ ...prev, [field]: value }));
    setErrors((prev) => ({ ...prev, [field]: undefined }));
  };


  const save = async () => {
    if (locked.current) return;
    const result = validateVehicleDraft(draft, { requireKm: kmEditable, today: today() });
    const missingCondition = props.mode === 'create' && condition === null;
    const missingRegistration = isNew && draft.registrationDate === null;
    if (!result.ok || missingCondition || missingRegistration) {
      setErrors({
        ...(result.ok ? {} : result.errors),
        ...(missingRegistration ? { registrationDate: MISSING_REGISTRATION } : {}),
      });
      setConditionError(missingCondition ? 'Scegli se è nuova o usata.' : undefined);
      notifyCheckData(...Object.values(result.ok ? {} : result.errors), missingRegistration ? MISSING_REGISTRATION : undefined, missingCondition ? 'Scegli se è nuova o usata.' : undefined);
      return;
    }
    let written = false;
    locked.current = true;
    setSaving(true);
    try {
      const excludeId = props.mode === 'edit' ? props.vehicle.id : null;
      // Un nome già usato da un'altra auto: avvisa e lascia scegliere (P55). In modifica, solo se il nome cambia.
      const nameChanged = props.mode === 'create' || !sameVehicleName(props.vehicle.name, result.value.name);
      if (nameChanged) {
        const same = (await listVehicles(db)).find((v) => v.id !== excludeId && sameVehicleName(v.name, result.value.name));
        if (same) {
          const proceed = await confirm(
            'Nome già usato',
            `Hai già un'auto che si chiama «${same.name}»${same.archived ? ' (archiviata)' : ''}. ` +
              'Con un nome diverso le riconosci meglio quando cambi auto. Salvare lo stesso?',
            { confirmLabel: 'Salva lo stesso', cancelLabel: 'Cambia nome', tone: 'warning' },
          );
          if (!proceed) return;
        }
      }
      if (result.value.plate) {
        const same = await findVehiclesWithPlate(db, result.value.plate, excludeId);
        if (same.length > 0) {
          const proceed = await confirm(
            'Targa già presente',
            `Anche l\'auto «${same[0].name}» ha la targa ${result.value.plate}. Vuoi salvare comunque?`,
            { confirmLabel: 'Salva comunque', tone: 'warning' },
          );
          if (!proceed) return;
        }
      }

      if (props.mode === 'create') {
        const planKeys = basePlans(result.value.fuelType, result.value).map((p) => p.key);
        const id = await createVehicle(db, result.value, {
          initialKm: result.km ?? 0,
          today: today(),
          planKeys,
          isNew,
        });
        written = true;
        // Errore a parte: l'auto è già creata, un secondo «Salva» ne farebbe un doppione.
        if (photoUri) {
          try {
            await saveVehiclePhoto(db, id, photoUri);
          } catch (error) {
            notify(
              'Foto non salvata',
              `L'auto è salvata, la foto no. Puoi aggiungerla toccando il cerchio dell'auto nella Home.\n\n(${error instanceof Error ? error.message : String(error)})`,
            );
          }
        }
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
        written = true;
        const partsChanged =
          before.fuelType !== result.value.fuelType ||
          before.timingDrive !== result.value.timingDrive ||
          before.hasAdblue !== result.value.hasAdblue;
        if (partsChanged) {
          const { id, fuelType: oldFuel } = before;
          const newFuel = result.value.fuelType;
          const tankAdded = newFuel === 'benzina_gpl' && oldFuel !== 'benzina_gpl' && (await addGplTankDeadline(db, id, today()));
          const asked = await offerMissingPlans(id, newFuel, result.value, tankAdded ? `${TANK_ADDED} ` : '');
          if (tankAdded && !asked) notify('Scadenza aggiunta', TANK_ADDED, 'success');
          await offerRemoval(before, newFuel, result.value);
        }
        allowExit();
        setDirty(false);
        props.onSaved(props.vehicle.id);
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

  /**
   * Dopo un cambio di alimentazione o di parti: chiede se aggiungere i piani che mancano. `before` va
   * davanti alla domanda, per non aprire una finestra in più. Restituisce false se non c'era niente da chiedere.
   */
  const offerMissingPlans = async (
    vehicleId: string,
    fuel: FuelType,
    parts: { timingDrive: TimingDrive | null; hasAdblue: boolean },
    before: string,
  ): Promise<boolean> => {
    const existing = await listPlans(db, vehicleId);
    const missing = missingStandardPlans(
      fuel,
      parts,
      existing.map((p) => p.templateItemKey),
    ).filter(isBasePlan);
    if (missing.length === 0) return false;
    const add = await confirm(
      'Aggiungere le scadenze che mancano?',
      `${before}Per ${forCarText(fuel)} ti propongo anche: ${missing.map((p) => p.name).join(', ')}. ` +
        "Quelle nuove sono da completare con l'ultima volta che sono state fatte.",
      { confirmLabel: 'Aggiungi', cancelLabel: 'Non aggiungere' },
    );
    if (!add) return true;
    await addStandardPlansToVehicle(
      db,
      vehicleId,
      missing.map((p) => p.key),
      today(),
      { withDeadlines: false },
    );
    return true;
  };

  /** Dopo un cambio di alimentazione o di parti: chiede se eliminare le scadenze che non servono più. */
  const offerRemoval = async (
    before: Vehicle,
    fuel: FuelType,
    parts: { timingDrive: TimingDrive | null; hasAdblue: boolean },
  ) => {
    const plans = obsoletePlans(
      { fuel: before.fuelType, parts: before },
      { fuel, parts },
      await listPlans(db, before.id),
    );
    const tank =
      before.fuelType === 'benzina_gpl' && fuel !== 'benzina_gpl'
        ? (await listOpenDeadlines(db, before.id)).find((d) => d.type === 'serbatoio_gpl')
        : undefined;
    const names = [...plans.map((p) => p.name), ...(tank ? ['Serbatoio GPL'] : [])];
    if (names.length === 0) return;
    const remove = await confirm(
      'Eliminare le scadenze che non servono più?',
      `Con questa modifica non servono più: ${names.join(', ')}. Se le elimini, gli interventi già registrati restano.`,
      { confirmLabel: 'Elimina', cancelLabel: 'Tienile', destructive: true },
    );
    if (!remove) return;
    const snapshots = [];
    for (const plan of plans) snapshots.push(await takeSnapshot(db, 'piano', plan.id));
    if (tank) snapshots.push(await takeSnapshot(db, 'scadenza', tank.id));
    await db.transaction(async (tx) => {
      for (const plan of plans) await deletePlan(tx, plan.id);
      if (tank) await deleteDeadline(tx, tank.id);
    });
    const message = names.length === 1 ? 'Scadenza eliminata' : `${names.length} scadenze eliminate`;
    offerUndo(db, message, mergeSnapshots(snapshots), refresh);
  };

  return (
    <View style={{ gap: SPACING.lg }}>
      {props.mode === 'create' ? (
        <NewVehiclePhotoCard
          uri={photoUri}
          onChange={(uri) => {
            setDirty(true);
            setPhotoUri(uri);
          }}
          disabled={saving}
        />
      ) : null}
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
                ? 'Mai fatto il tagliando: le scadenze partono dalla data di immatricolazione, a 0 km.'
                : condition === 'usata'
                  ? "Dopo ti chiedo quando hai fatto l'ultimo tagliando e, se c'è, cambiato la cinghia."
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
        {draft.fuelType === 'diesel' ? (
          <ChoiceField<'si' | 'no'>
            label="Ha l'AdBlue?"
            options={ADBLUE_OPTIONS}
            value={draft.hasAdblue ? 'si' : 'no'}
            onChange={(v) => update('hasAdblue', v === 'si')}
            hint="Lo capisci dal tappo blu accanto a quello del gasolio."
          />
        ) : null}
        <ChoiceField<TimingDrive | 'non_so'>
          label="Distribuzione"
          options={TIMING_OPTIONS}
          value={draft.timingDrive}
          onChange={(v) => update('timingDrive', v)}
          hint="La cinghia va cambiata ogni tanto, la catena di solito no. Se non lo sai, ti propongo il cambio della cinghia: quando lo scopri, scegli qui e ti chiedo se eliminarlo."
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
          required={isNew}
          hint={
            isNew
              ? 'Da qui partono tagliando, revisione (dopo 4 anni) e le altre scadenze.'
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
            <AppText>{`${formatKm(props.currentKm.km)} (dato ${withArticle('del', props.currentKm.date)})`}</AppText>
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

      <SaveButton label={saving ? 'Salvataggio…' : 'Salva'} onPress={save} disabled={saving} />
    </View>
  );
}
