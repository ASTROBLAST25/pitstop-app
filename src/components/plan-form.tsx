/**
 * Modulo del piano di manutenzione (SPEC.md §6.2, S6). Dalla v1.1 (P48) è corto: nome, ogni quanto e
 * ultima volta, con «Non lo so» (conta da oggi) e «Mai fatta dall'immatricolazione» (solo se
 * contando da lì non sarebbe già scaduta). Gruppo, "Al tagliando" e note stanno in «Altre opzioni», chiusa.
 * - Gruppo e icona (v1.1, PROGETTO-LAVORI-10-12-2026): il colore lo dà il gruppo, l'icona è del lavoro.
 *   L'icona sta accanto al nome: toccandola si apre «Scegli l'icona» (piano/icona, P52).
 *   Si salva null se l'icona è quella di partenza; cambiando gruppo resta solo un'icona scelta a mano.
 * - Nuova: nome e ultima volta obbligatori (così non resta "da completare"). Da una consigliata
 *   (`standard`) è già tutto compilato tranne l'ultima volta.
 * - Modifica: l'ultima volta si può lasciare vuota (il piano resta "da completare").
 * - Un lavoro "A ogni tagliando" segue l'intervallo del tagliando (P50): al posto dei due campi la
 *   scritta "Segue il tagliando: ogni …"; si cambia dalla matita del tagliando.
 */
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { getCurrentKm, listReadings } from '@/db/odometer';
import { createPlan, listPlans, updatePlan } from '@/db/plans';
import { useDb } from '@/db/provider';
import { today } from '@/domain/clock';
import { formatKm, parseIntegerInput, withArticle } from '@/domain/format';
import { canCountFromRegistration, describeInterval, validatePlanDraft, type MaintenancePlan, type PlanDraft, type PlanField } from '@/domain/plan';
import { MAX_CUSTOM_CATEGORIES } from '@/domain/categories';
import { visibleCategories, type ServiceCategory } from '@/domain/service';
import { SERVICE_SLOT_LABELS, serviceSlotChoices, type ServiceSlot, type StandardPlan } from '@/domain/standard-plans';
import { isInTagliando } from '@/domain/tagliando';
import { useAppState, useCategoryInfo } from '@/state/app-state';
import { newCategoryRequest, onCategoryCreated } from '@/state/category-events';
import { newIconRequest, onIconChosen } from '@/state/icon-events';
import { accentColor, defaultPlanIcon, iconToStore, isPlanIcon, planIcon } from '@/theme/accents';
import { RADIUS, SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

import { confirm, notify, notifyCheckData } from './confirm';
import { DateField } from './date-field';
import { AppText, Button, Card, ChoiceField, Icon, SaveButton, TextField, type IconName } from './ui';
import { allowExit, useUnsavedGuard } from './unsaved';
import { IconBubble } from './visuals';


const SLOT_HINTS: Record<ServiceSlot, string> = {
  tagliando: 'È il tagliando stesso: raccoglie i lavori che si fanno al tagliando, con un solo avviso.',
  ogni: 'Sta nel tagliando e, registrando un tagliando, è già spuntato. Ti avvisa il tagliando.',
  alterno: 'Si fa al tagliando, ma non ogni volta: solo quando è il momento.',
  parte: 'Una scadenza a parte, con il suo avviso.',
};

type Props =
  | { mode: 'create'; vehicleId: string; standard?: StandardPlan | null; onSaved: (id: string, inTagliando: boolean) => void }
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
  const { categories, vehicles, selectedVehicle } = useAppState();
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
  // Il lavoro è a km (i suoi, o quelli del tagliando che segue): servono i km dell'ultima volta.
  const needsKm = followsTagliando ? tagliando?.intervalKm != null : draft.intervalKmText.trim() !== '';
  const [errors, setErrors] = useState<Partial<Record<PlanField, string>>>({});
  const [saving, setSaving] = useState(false);
  // `saving` cambia solo al prossimo disegno: due tocchi ravvicinati passerebbero entrambi.
  const locked = useRef(false);
  const [dirty, setDirty] = useState(false);
  useUnsavedGuard(dirty);
  // I km attuali, per sapere se «Mai fatta dall'immatricolazione» ha senso.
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

  // L'icona scelta a mano (null = non toccata): segue il gruppo, salvo quella già scelta per il lavoro.
  const categoryOf = useCategoryInfo();
  const [pickedIcon, setPickedIcon] = useState<IconName | null>(null);
  const templateItemKey = props.mode === 'edit' ? props.plan.templateItemKey : (props.standard?.key ?? null);
  const shownCategory = draft.category ?? 'altro';
  // L'icona scelta a mano resta anche cambiando gruppo; quella di partenza segue il gruppo.
  const startIcon: IconName = planIcon(
    { category: shownCategory, templateItemKey, icon: props.mode === 'edit' ? props.plan.icon : null },
    categoryOf,
  );
  const shownIcon: IconName = pickedIcon ?? startIcon;
  const groupColor = accentColor(categoryOf(shownCategory).accent, palette);

  const update = <K extends PlanField>(field: K, value: PlanDraft[K]) => {
    setDirty(true);
    setDraft((prev) => ({ ...prev, [field]: value }));
    setErrors((prev) => ({ ...prev, [field]: undefined }));
  };

  // «Scegli l'icona» (P52): tornando qui, l'icona scelta si vede subito; si salva con «Salva».
  const [iconRequest] = useState(newIconRequest);
  useEffect(
    () =>
      onIconChosen(iconRequest, (icon) => {
        if (!isPlanIcon(icon)) return;
        setDirty(true);
        setPickedIcon(icon);
      }),
    [iconRequest],
  );
  // `partenza` è l'icona di partenza vera, non quella già salvata: così si può sempre tornare indietro.
  const chooseIcon = () =>
    router.push({
      pathname: '/piano/icona',
      params: {
        richiesta: iconRequest,
        icona: shownIcon,
        partenza: defaultPlanIcon({ category: shownCategory, templateItemKey }, categoryOf),
        colore: groupColor,
      },
    });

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
    if (locked.current) return;
    let written = false;
    locked.current = true;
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
      const icon = iconToStore(shownIcon, { category: shownCategory, templateItemKey }, categoryOf);
      const result = validatePlanDraft({ ...checked, icon }, { today: today(), readings });
      // Nuova: nome e ultima volta obbligatori (P48).
      const extra: Partial<Record<PlanField, string>> = {};
      if (isCreate && !draft.name.trim()) extra.name = 'Scrivi il nome, per esempio «Batteria».';
      if (isCreate && !draft.baselineDate) {
        extra.baselineDate = 'Scegli la data, oppure tocca «Non lo so».';
        // I km mancanti si dicono insieme alla data, non al secondo «Salva» (P103).
        if (checked.intervalKmText.trim() && !checked.baselineKmText.trim()) {
          extra.baselineKmText = 'Il lavoro è a km: inserisci anche i km di quel giorno.';
        }
      }
      if (!result.ok || Object.keys(extra).length > 0) {
        const all = { ...(result.ok ? {} : result.errors), ...extra };
        setErrors(all);
        if (all.category || all.notes) setMoreOpen(true);
        notifyCheckData(...Object.values(all));
        return;
      }
      if (props.mode === 'create') {
        const newId = await createPlan(db, vehicleId, result.value, props.standard?.key ?? null);
        written = true;
        allowExit();
        setDirty(false);
        // Senza un tagliando attivo, il lavoro sta tra le altre scadenze (domain/tagliando.ts, groupTagliando).
        props.onSaved(newId, tagliando !== null && isInTagliando(result.value.serviceSlot));
      } else {
        await updatePlan(db, props.plan.id, result.value);
        written = true;
        allowExit();
        setDirty(false);
        props.onSaved(props.plan.id);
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

  const lastService = props.mode === 'edit' ? props.lastService : null;

  // «Modifica»: chi cambia la data dell'ultima volta forse l'ha appena fatto. Meglio un intervento,
  // che resta nello storico e nei costi (v1.4, SPEC.md P67). Solo per un lavoro attivo dell'auto
  // selezionata, come «Ho fatto questo lavoro» nella pagina del lavoro.
  const editedPlan = props.mode === 'edit' ? props.plan : null;
  const suggestService =
    editedPlan !== null &&
    editedPlan.active &&
    editedPlan.vehicleId === selectedVehicle?.id &&
    draft.baselineDate !== editedPlan.baselineDate;
  const registerService = async () => {
    if (!editedPlan) return;
    const ok = await confirm(
      'Lasciare le modifiche?',
      'Le modifiche a questa scadenza non si salvano. Si apre «Nuovo intervento» con questo lavoro già scelto: la data la metti lì.',
      { confirmLabel: 'Registra intervento', cancelLabel: 'Resta', tone: 'warning' },
    );
    if (!ok) return;
    allowExit();
    setDirty(false);
    router.replace({ pathname: '/intervento/nuovo', params: { lavoro: editedPlan.id } });
  };

  /** «Non lo so» (conta da oggi): oggi e i km attuali. */
  const countFromToday = async () => {
    const km = await getCurrentKm(db, vehicleId);
    setDirty(true);
    setDraft((prev) => ({ ...prev, baselineDate: today(), baselineKmText: km ? String(km.km) : prev.baselineKmText }));
    setErrors((prev) => ({ ...prev, baselineDate: undefined, baselineKmText: undefined }));
  };
  /** «Mai fatta dall'immatricolazione»: la data di immatricolazione a 0 km. */
  const countFromRegistration = () => {
    if (!vehicle?.registrationDate) return;
    setDirty(true);
    setDraft((prev) => ({ ...prev, baselineDate: vehicle.registrationDate, baselineKmText: '0' }));
    setErrors((prev) => ({ ...prev, baselineDate: undefined, baselineKmText: undefined }));
  };

  return (
    <View style={{ gap: SPACING.lg }}>
      <Card style={{ gap: SPACING.lg }}>
        <View style={styles.nameRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Cambia l'icona"
            accessibilityHint="Apre la pagina con le icone"
            onPress={chooseIcon}
            hitSlop={8}
            style={({ pressed }) => [styles.iconButton, { opacity: pressed ? 0.7 : 1 }]}>
            <IconBubble icon={shownIcon} color={groupColor} size={56} />
            <View style={[styles.editBadge, { backgroundColor: palette.surface, borderColor: palette.border }]}>
              <Icon name="edit" size={14} color={palette.primary} />
            </View>
          </Pressable>
          <View style={styles.flex}>
            <TextField
              label="Nome"
              required={isCreate}
              value={draft.name}
              onChangeText={(t) => update('name', t)}
              error={errors.name}
              placeholder="Es. Batteria"
              maxLength={80}
              hint={isCreate ? undefined : 'Facoltativo: se lo lasci vuoto uso il nome del gruppo.'}
            />
          </View>
        </View>
        {followsTagliando && tagliando ? (
          <View style={{ gap: SPACING.xs }}>
            <AppText style={styles.bold}>{`Segue il tagliando: ${describeInterval(tagliando)}.`}</AppText>
            <AppText variant="caption">Per cambiarlo: apri il tagliando e tocca la matita in alto.</AppText>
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
        <AppText variant="subtitle">{isCreate ? "Quando l'hai fatta l'ultima volta?" : 'Ultima volta'}</AppText>
        {lastService ? (
          <AppText variant="caption">
            {`C'è un intervento collegato ${withArticle('del', lastService.date)} a ${formatKm(lastService.km)}: se è più recente, conta quello.`}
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
        {suggestService ? (
          <View style={[styles.notice, { backgroundColor: palette.surfaceAlt }]}>
            <View style={styles.noticeRow}>
              <Icon name="info" size={20} color={palette.primary} />
              <AppText style={styles.flex}>
                Se l&apos;hai appena fatto, registra un intervento: così resta nello storico e nei costi.
              </AppText>
            </View>
            <Button label="Registra un intervento" icon="add" variant="secondary" onPress={registerService} />
          </View>
        ) : null}
        <TextField
          label="Km di quel giorno"
          required={isCreate && needsKm}
          value={draft.baselineKmText}
          onChangeText={(t) => update('baselineKmText', t)}
          error={errors.baselineKmText}
          keyboardType="number-pad"
          placeholder="Es. 182000"
          hint={needsKm ? 'Servono perché la scadenza è a km.' : undefined}
        />
        {/* Con un intervento registrato la data si sa: «Non lo so» sposterebbe in avanti la scadenza (P102). */}
        {lastService ? null : (
          <View style={{ gap: SPACING.xs }}>
            <Button label="Non lo so" icon="today" variant="secondary" onPress={countFromToday} />
            <AppText variant="caption">Conta da oggi, con i km di oggi.</AppText>
          </View>
        )}
        {canCountFromRegistration({
          registrationDate: vehicle?.registrationDate ?? null,
          intervalKm: followsTagliando && tagliando ? tagliando.intervalKm : parseIntegerInput(draft.intervalKmText),
          intervalMonths: followsTagliando && tagliando ? tagliando.intervalMonths : parseIntegerInput(draft.intervalMonthsText),
          currentKm,
          today: today(),
        }) ? (
          <View style={{ gap: SPACING.xs }}>
            <Button label="Mai fatta dall'immatricolazione" icon="directions_car" variant="secondary" onPress={countFromRegistration} />
            <AppText variant="caption">Conta da quel giorno, a 0 km.</AppText>
          </View>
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
        {moreOpen ? null : <AppText variant="caption">Gruppo, se si fa al tagliando, note.</AppText>}
        {moreOpen ? (
          <>
            <ChoiceField<ServiceCategory>
              label="Gruppo"
              required
              options={categoryOptions}
              value={draft.category}
              onChange={(v) => update('category', v)}
              error={errors.category}
              hint="Il colore viene dal gruppo."
              extra={
                canAddCategory
                  ? {
                      label: 'Nuovo',
                      icon: 'add',
                      accessibilityLabel: 'Nuovo gruppo',
                      onPress: () => router.push({ pathname: '/impostazioni/gruppo', params: { modulo: categoryRequest } }),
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

      <SaveButton label={saving ? 'Salvataggio…' : 'Salva'} onPress={save} disabled={saving} />
    </View>
  );
}

const styles = StyleSheet.create({
  moreHeader: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, minHeight: 44 },
  // Avviso «registra un intervento» in Modifica (P67).
  notice: { gap: SPACING.md, padding: SPACING.md, borderRadius: RADIUS.md },
  noticeRow: { flexDirection: 'row', gap: SPACING.sm, alignItems: 'flex-start' },
  // L'icona accanto al nome (P52): toccandola si apre «Scegli l'icona».
  nameRow: { flexDirection: 'row', alignItems: 'flex-start', gap: SPACING.md },
  iconButton: { marginTop: 22 },
  editBadge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  flex: { flex: 1 },
  bold: { fontWeight: '600' },
});
