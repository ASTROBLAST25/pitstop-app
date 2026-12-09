/**
 * Modulo del piano di manutenzione (SPEC.md §6.2, S6). Dalla v1.1 (P48) è corto: nome, ogni quanto e
 * ultima volta, con «Non lo so: conta da oggi» (e «Mai fatta: conta dall'immatricolazione», solo se
 * contando da lì non sarebbe già scaduta). Categoria, "Al tagliando" e note stanno in «Altre opzioni», chiusa.
 * - Nuova: nome e ultima volta obbligatori (così non resta "da completare"). Da una consigliata
 *   (`standard`) è già tutto compilato tranne l'ultima volta.
 * - Modifica: l'ultima volta si può lasciare vuota (il piano resta "da completare").
 * - Un lavoro "A ogni tagliando" segue l'intervallo del tagliando (P50): al posto dei due campi la
 *   scritta "Segue il tagliando: ogni …"; si cambia da «Modifica il tagliando».
 */
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { getCurrentKm, listReadings } from '@/db/odometer';
import { createPlan, listPlans, updatePlan } from '@/db/plans';
import { useDb } from '@/db/provider';
import { today } from '@/domain/clock';
import { formatDate, formatKm, parseIntegerInput } from '@/domain/format';
import { canCountFromRegistration, describeInterval, validatePlanDraft, type MaintenancePlan, type PlanDraft, type PlanField } from '@/domain/plan';
import { MAX_CUSTOM_CATEGORIES } from '@/domain/categories';
import { visibleCategories, type ServiceCategory } from '@/domain/service';
import { SERVICE_SLOT_LABELS, serviceSlotChoices, type ServiceSlot, type StandardPlan } from '@/domain/standard-plans';
import { useAppState } from '@/state/app-state';
import { newCategoryRequest, onCategoryCreated } from '@/state/category-events';
import { SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

import { notify } from './confirm';
import { DateField } from './date-field';
import { AppText, Button, Card, ChoiceField, Icon, TextField } from './ui';
import { allowExit, useUnsavedGuard } from './unsaved';


const SLOT_HINTS: Record<ServiceSlot, string> = {
  tagliando: 'È il tagliando stesso: raccoglie le manutenzioni che si fanno al tagliando, con un avviso solo.',
  ogni: 'Sta nel tagliando e, registrando un tagliando, è già spuntata. Ti avvisa il tagliando.',
  alterno: 'Si fa al tagliando, ma non ogni volta: solo quando è il momento.',
  parte: 'Un lavoro a parte, con il suo avviso.',
};

type Props =
  | { mode: 'create'; vehicleId: string; standard?: StandardPlan | null; onSaved: (id: string) => void }
  | { mode: 'edit'; plan: MaintenancePlan; lastService: { date: string; km: number } | null; onSaved: (id: string) => void };

function initialDraft(props: Props): PlanDraft {
  if (props.mode === 'create') {
    const s = props.standard ?? null;
    return {
      name: s?.name ?? '',
      // Una manutenzione creata da zero: "Altro" e "a parte", da cambiare in «Altre opzioni».
      category: s?.category ?? 'altro',
      intervalKmText: s?.intervalKm != null ? String(s.intervalKm) : '',
      intervalMonthsText: s?.intervalMonths != null ? String(s.intervalMonths) : '',
      baselineDate: null,
      baselineKmText: '',
      serviceSlot: s?.slot ?? 'parte',
      notes: s?.note ?? '',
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
  const palette = usePalette();
  const { categories, vehicles } = useAppState();
  const vehicleId = props.mode === 'create' ? props.vehicleId : props.plan.vehicleId;
  const vehicle = vehicles.find((v) => v.id === vehicleId) ?? null;
  const fuel = vehicle?.fuelType ?? null;
  const isCreate = props.mode === 'create';
  const [moreOpen, setMoreOpen] = useState(false);
  // L'intervallo del tagliando dell'auto: i lavori "A ogni tagliando" lo seguono (P50).
  const [tagliando, setTagliando] = useState<{ intervalKm: number | null; intervalMonths: number | null } | null>(null);
  const editedId = props.mode === 'edit' ? props.plan.id : null;
  useEffect(() => {
    let active = true;
    listPlans(db, vehicleId)
      .then((plans) => {
        const t = plans
          .filter((p) => p.active && p.serviceSlot === 'tagliando' && p.id !== editedId)
          .sort((a, b) => a.position - b.position)[0];
        if (active) setTagliando(t ? { intervalKm: t.intervalKm, intervalMonths: t.intervalMonths } : null);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [db, vehicleId, editedId]);
  // Le categorie nascoste (P38) e quelle che non servono all'alimentazione dell'auto non si
  // propongono, tranne quella che il piano ha già.
  const categoryOptions = visibleCategories(categories, props.mode === 'edit' ? props.plan.category : null, fuel).map((c) => ({
    value: c.key,
    label: c.label,
  }));
  const canAddCategory = categories.filter((c) => c.custom).length < MAX_CUSTOM_CATEGORIES;
  const [draft, setDraft] = useState<PlanDraft>(() => initialDraft(props));
  // «È il tagliando» solo se la manutenzione lo è già (v1.1).
  const slotOptions = serviceSlotChoices(props.mode === 'edit' ? props.plan.serviceSlot : 'parte').map((value) => ({
    value,
    label: SERVICE_SLOT_LABELS[value],
  }));
  const followsTagliando = draft.serviceSlot === 'ogni' && tagliando !== null;
  const [errors, setErrors] = useState<Partial<Record<PlanField, string>>>({});
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  useUnsavedGuard(dirty);
  // I km attuali, per sapere se «Mai fatta: conta dall'immatricolazione» ha senso.
  const [currentKm, setCurrentKm] = useState<number | null>(null);
  useEffect(() => {
    let active = true;
    getCurrentKm(db, vehicleId)
      .then((km) => {
        if (active) setCurrentKm(km?.km ?? null);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [db, vehicleId]);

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
      // "A ogni tagliando": l'intervallo è quello del tagliando (lo riallinea anche il salvataggio).
      const checked =
        followsTagliando && tagliando
          ? {
              ...draft,
              intervalKmText: tagliando.intervalKm !== null ? String(tagliando.intervalKm) : '',
              intervalMonthsText: tagliando.intervalMonths !== null ? String(tagliando.intervalMonths) : '',
            }
          : draft;
      const result = validatePlanDraft(checked, { today: today(), readings });
      // Nuova: nome e ultima volta obbligatori (P48).
      const extra: Partial<Record<PlanField, string>> = {};
      if (isCreate && !draft.name.trim()) extra.name = 'Scrivi il nome, per esempio «Batteria».';
      if (isCreate && !draft.baselineDate) extra.baselineDate = 'Scegli la data, oppure tocca «Non lo so: conta da oggi».';
      if (!result.ok || Object.keys(extra).length > 0) {
        const all = { ...(result.ok ? {} : result.errors), ...extra };
        setErrors(all);
        if (all.category || all.notes) setMoreOpen(true);
        notify('Controlla i dati', 'Alcuni campi non sono validi: sono segnati in rosso.', 'warning');
        return;
      }
      if (props.mode === 'create') {
        const newId = await createPlan(db, vehicleId, result.value, props.standard?.key ?? null);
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

  /** «Non lo so: conta da oggi»: oggi e i km attuali. */
  const countFromToday = async () => {
    const km = await getCurrentKm(db, vehicleId);
    setDirty(true);
    setDraft((prev) => ({ ...prev, baselineDate: today(), baselineKmText: km ? String(km.km) : prev.baselineKmText }));
    setErrors((prev) => ({ ...prev, baselineDate: undefined, baselineKmText: undefined }));
  };
  /** «Mai fatta: conta dall'immatricolazione»: quella data a 0 km. */
  const countFromRegistration = () => {
    if (!vehicle?.registrationDate) return;
    setDirty(true);
    setDraft((prev) => ({ ...prev, baselineDate: vehicle.registrationDate, baselineKmText: '0' }));
    setErrors((prev) => ({ ...prev, baselineDate: undefined, baselineKmText: undefined }));
  };

  return (
    <View style={{ gap: SPACING.lg }}>
      <Card style={{ gap: SPACING.lg }}>
        <TextField
          label="Nome"
          required={isCreate}
          value={draft.name}
          onChangeText={(t) => update('name', t)}
          error={errors.name}
          placeholder="Es. Batteria"
          maxLength={80}
          hint={isCreate ? undefined : 'Facoltativo: se lo lasci vuoto uso il nome della categoria.'}
        />
        {followsTagliando && tagliando ? (
          <View style={{ gap: SPACING.xs }}>
            <AppText style={styles.bold}>{`Segue il tagliando: ${describeInterval(tagliando)}.`}</AppText>
            <AppText variant="caption">Per cambiarlo: pagina del tagliando, «Modifica il tagliando».</AppText>
          </View>
        ) : (
          <>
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
          </>
        )}
      </Card>

      <Card style={{ gap: SPACING.lg }}>
        <AppText variant="subtitle">{isCreate ? "Quando l'hai fatta l'ultima volta?" : 'Ultima esecuzione'}</AppText>
        {isCreate ? null : (
          <AppText variant="caption">
            Quando è stato fatto l&apos;ultima volta. Se non lo sai, lascia vuoto: la manutenzione resta senza data.
          </AppText>
        )}
        {lastService ? (
          <AppText variant="caption">
            {`C'è un intervento collegato del ${formatDate(lastService.date)} a ${formatKm(lastService.km)}: se è più recente, conta quello.`}
          </AppText>
        ) : null}
        <DateField
          label="Data"
          required={isCreate}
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
          hint={(followsTagliando ? tagliando?.intervalKm != null : draft.intervalKmText.trim()) ? 'Servono perché la manutenzione è a km.' : undefined}
        />
        <Button label="Non lo so: conta da oggi" icon="today" variant="secondary" onPress={countFromToday} />
        {canCountFromRegistration({
          registrationDate: vehicle?.registrationDate ?? null,
          intervalKm: followsTagliando && tagliando ? tagliando.intervalKm : parseIntegerInput(draft.intervalKmText),
          intervalMonths: followsTagliando && tagliando ? tagliando.intervalMonths : parseIntegerInput(draft.intervalMonthsText),
          currentKm,
          today: today(),
        }) ? (
          <Button label="Mai fatta: conta dall'immatricolazione" variant="ghost" onPress={countFromRegistration} />
        ) : null}
      </Card>

      <Card style={{ gap: SPACING.lg }}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: moreOpen }}
          onPress={() => setMoreOpen((o) => !o)}
          style={styles.moreHeader}>
          <AppText variant="subtitle" style={styles.flex}>
            Altre opzioni
          </AppText>
          <Icon name={moreOpen ? 'expand_less' : 'expand_more'} color={palette.textSecondary} />
        </Pressable>
        {moreOpen ? null : <AppText variant="caption">Categoria, se si fa al tagliando, note.</AppText>}
        {moreOpen ? (
          <>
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
            <ChoiceField<ServiceSlot>
              label="Al tagliando"
              options={slotOptions}
              value={draft.serviceSlot}
              onChange={(v) => update('serviceSlot', v)}
              hint={SLOT_HINTS[draft.serviceSlot]}
            />
            <TextField
              label="Note"
              value={draft.notes}
              onChangeText={(t) => update('notes', t)}
              error={errors.notes}
              multiline
              maxLength={1000}
            />
          </>
        ) : null}
      </Card>

      <Button label={saving ? 'Salvataggio…' : 'Salva'} icon="check" onPress={save} disabled={saving} />
    </View>
  );
}

const styles = StyleSheet.create({
  moreHeader: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, minHeight: 44 },
  flex: { flex: 1 },
  bold: { fontWeight: '600' },
});
