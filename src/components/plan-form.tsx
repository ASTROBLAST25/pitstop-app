/**
 * Modulo del piano di manutenzione (SPEC.md §6.2, S6): nome, categoria, intervalli, "Al tagliando"
 * (v1.1), ultima esecuzione (facoltativa: senza, il piano resta "da completare") e note.
 */
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { listReadings } from '@/db/odometer';
import { createPlan, updatePlan } from '@/db/plans';
import { useDb } from '@/db/provider';
import { today } from '@/domain/clock';
import { formatDate, formatKm } from '@/domain/format';
import { validatePlanDraft, type MaintenancePlan, type PlanDraft, type PlanField } from '@/domain/plan';
import { MAX_CUSTOM_CATEGORIES } from '@/domain/categories';
import { visibleCategories, type ServiceCategory } from '@/domain/service';
import { SERVICE_SLOT_LABELS, SERVICE_SLOTS, type ServiceSlot } from '@/domain/standard-plans';
import { useAppState } from '@/state/app-state';
import { newCategoryRequest, onCategoryCreated } from '@/state/category-events';
import { SPACING } from '@/theme/colors';

import { notify } from './confirm';
import { DateField } from './date-field';
import { AppText, Button, Card, ChoiceField, TextField } from './ui';
import { allowExit, useUnsavedGuard } from './unsaved';

const SLOT_OPTIONS = SERVICE_SLOTS.map((value) => ({ value, label: SERVICE_SLOT_LABELS[value] }));

const SLOT_HINTS: Record<ServiceSlot, string> = {
  tagliando: 'È il tagliando stesso: raccoglie le manutenzioni che si fanno al tagliando, con un avviso solo.',
  ogni: 'Sta nel tagliando e, registrando un tagliando, è già spuntata. Ti avvisa il tagliando.',
  alterno:
    "Sta nel tagliando, ma registrando un tagliando è già spuntata solo quando la sua scadenza è vicina. Ti avvisa il tagliando, oppure lei se scade prima.",
  parte: 'Un lavoro a parte, con il suo avviso.',
};

type Props =
  | { mode: 'create'; vehicleId: string; onSaved: (id: string) => void }
  | { mode: 'edit'; plan: MaintenancePlan; lastService: { date: string; km: number } | null; onSaved: (id: string) => void };

function initialDraft(props: Props): PlanDraft {
  if (props.mode === 'create') {
    return {
      name: '',
      category: null,
      intervalKmText: '',
      intervalMonthsText: '',
      baselineDate: null,
      baselineKmText: '',
      serviceSlot: 'parte',
      notes: '',
    };
  }
  const p = props.plan;
  return {
    name: p.name,
    category: p.category,
    intervalKmText: p.intervalKm !== null ? String(p.intervalKm) : '',
    intervalMonthsText: p.intervalMonths !== null ? String(p.intervalMonths) : '',
    baselineDate: p.baselineDate,
    baselineKmText: p.baselineKm !== null ? String(p.baselineKm) : '',
    serviceSlot: p.serviceSlot,
    notes: p.notes ?? '',
  };
}

export function PlanForm(props: Props) {
  const db = useDb();
  const { categories, vehicles } = useAppState();
  const vehicleId = props.mode === 'create' ? props.vehicleId : props.plan.vehicleId;
  const fuel = vehicles.find((v) => v.id === vehicleId)?.fuelType ?? null;
  // Le categorie nascoste (P38) e quelle che non servono all'alimentazione dell'auto non si
  // propongono, tranne quella che il piano ha già.
  const categoryOptions = visibleCategories(categories, props.mode === 'edit' ? props.plan.category : null, fuel).map((c) => ({
    value: c.key,
    label: c.label,
  }));
  const canAddCategory = categories.filter((c) => c.custom).length < MAX_CUSTOM_CATEGORIES;
  const [draft, setDraft] = useState<PlanDraft>(() => initialDraft(props));
  const [errors, setErrors] = useState<Partial<Record<PlanField, string>>>({});
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  useUnsavedGuard(dirty);

  const update = <K extends PlanField>(field: K, value: PlanDraft[K]) => {
    setDirty(true);
    setDraft((prev) => ({ ...prev, [field]: value }));
    setErrors((prev) => ({ ...prev, [field]: undefined }));
  };

  // "+ Nuova" categoria: tornando qui, quella appena creata è già scelta (P38).
  const [categoryRequest] = useState(newCategoryRequest);
  useEffect(
    () =>
      onCategoryCreated(categoryRequest, (key) => {
        setDraft((prev) => ({ ...prev, category: key as ServiceCategory }));
        setErrors((prev) => ({ ...prev, category: undefined }));
      }),
    [categoryRequest],
  );

  const save = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const readings = await listReadings(db, vehicleId);
      const result = validatePlanDraft(draft, { today: today(), readings });
      if (!result.ok) {
        setErrors(result.errors);
        notify('Controlla i dati', 'Alcuni campi non sono validi: sono segnati in rosso.', 'warning');
        return;
      }
      if (props.mode === 'create') {
        const newId = await createPlan(db, vehicleId, result.value);
        allowExit();
        setDirty(false);
        props.onSaved(newId);
      } else {
        await updatePlan(db, props.plan.id, result.value);
        allowExit();
        setDirty(false);
        props.onSaved(props.plan.id);
      }
    } catch (error) {
      notify('Salvataggio non riuscito', error instanceof Error ? error.message : String(error));
    } finally {
      setSaving(false);
    }
  };

  const lastService = props.mode === 'edit' ? props.lastService : null;

  return (
    <View style={{ gap: SPACING.lg }}>
      <Card style={{ gap: SPACING.lg }}>
        <TextField
          label="Nome"
          value={draft.name}
          onChangeText={(t) => update('name', t)}
          error={errors.name}
          placeholder="Es. Olio motore e filtro olio"
          maxLength={80}
          hint="Facoltativo: se lo lasci vuoto uso il nome della categoria."
        />
        <ChoiceField<ServiceCategory>
          label="Categoria"
          required
          options={categoryOptions}
          value={draft.category}
          onChange={(v) => update('category', v)}
          error={errors.category}
          hint="Quando registri un intervento di questa categoria, la manutenzione si trova tra i lavori da spuntare."
          extra={
            canAddCategory
              ? {
                  label: 'Nuova',
                  icon: 'add',
                  accessibilityLabel: 'Nuova categoria',
                  onPress: () => router.push({ pathname: '/impostazioni/categoria', params: { modulo: categoryRequest } }),
                }
              : undefined
          }
        />
        <TextField
          label="Ogni quanti km"
          value={draft.intervalKmText}
          onChangeText={(t) => update('intervalKmText', t)}
          error={errors.intervalKmText}
          keyboardType="number-pad"
          placeholder="Es. 15000"
        />
        <TextField
          label="Ogni quanti mesi"
          value={draft.intervalMonthsText}
          onChangeText={(t) => update('intervalMonthsText', t)}
          error={errors.intervalMonthsText}
          keyboardType="number-pad"
          placeholder="Es. 12"
          hint="Puoi indicare i km, i mesi o entrambi: vale quello che arriva prima."
        />
        <ChoiceField<ServiceSlot>
          label="Al tagliando"
          options={SLOT_OPTIONS}
          value={draft.serviceSlot}
          onChange={(v) => update('serviceSlot', v)}
          hint={SLOT_HINTS[draft.serviceSlot]}
        />
      </Card>

      <Card style={{ gap: SPACING.lg }}>
        <AppText variant="subtitle">Ultima esecuzione</AppText>
        <AppText variant="caption">
          Quando è stato fatto l&apos;ultima volta. Se non lo sai, lascia vuoto: la manutenzione resta senza data.
        </AppText>
        {lastService ? (
          <AppText variant="caption">
            {`C'è un intervento collegato del ${formatDate(lastService.date)} a ${formatKm(lastService.km)}: se è più recente, conta quello.`}
          </AppText>
        ) : null}
        <DateField
          label="Data"
          value={draft.baselineDate}
          onChange={(v) => update('baselineDate', v)}
          maximumDate={today()}
          error={errors.baselineDate}
        />
        <TextField
          label="Km di quel giorno"
          value={draft.baselineKmText}
          onChangeText={(t) => update('baselineKmText', t)}
          error={errors.baselineKmText}
          keyboardType="number-pad"
          placeholder="Es. 182000"
          hint={draft.intervalKmText.trim() ? 'Servono perché la manutenzione è a km.' : undefined}
        />
      </Card>

      <Card>
        <TextField
          label="Note"
          value={draft.notes}
          onChangeText={(t) => update('notes', t)}
          error={errors.notes}
          multiline
          maxLength={1000}
        />
      </Card>

      <Button label={saving ? 'Salvataggio…' : 'Salva'} icon="check" onPress={save} disabled={saving} />
    </View>
  );
}
