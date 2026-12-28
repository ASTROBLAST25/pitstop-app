/**
 * Un gruppo di lavori (v1.1, «Gruppi», PROGETTO-LAVORI-10-12-2026; prima «Categoria»,
 * SPEC.md §6.2, P36 e P38). Il colore del gruppo vale per tutti i suoi lavori e interventi; l'icona
 * è di ogni lavoro (si cambia dal lavoro).
 *
 * - Senza parametro `id`: gruppo nuovo, con il primo colore che non usa nessun altro tuo gruppo, e
 *   un'icona (serve dove il gruppo compare da solo: interventi e costi). Con `modulo` (dal "+ Nuovo"
 *   del modulo di un lavoro: il suo numero di richiesta) dopo il salvataggio quel modulo lo sceglie.
 * - Un tuo gruppo (`id` "c_…"): nome, colore e icona; "Elimina" (interventi e lavori → "Altro").
 * - Nei tuoi gruppi (nuovi o no) l'icona sta accanto al nome: toccandola si apre «Scegli l'icona»
 *   (piano/icona, come nei lavori; scelta dell'utente del 13/12/2026, P54).
 * - Un gruppo già pronto: solo il colore (il nome resta) e "Ripristina com'era".
 * - Di un gruppo che c'è già, l'elenco dei lavori dell'auto scelta, ciascuno con «Sposta».
 * - Se hai cambiato nome, colore o icona, Indietro chiede «Uscire senza salvare?» (unsaved.ts, dal 13/12/2026).
 */
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { confirm, notify } from '@/components/confirm';
import { ColorPicker } from '@/components/icon-picker';
import { AppText, Button, Card, Icon, SaveButton, Screen, TextField, type IconName } from '@/components/ui';
import { allowExit, useUnsavedGuard } from '@/components/unsaved';
import { CategoryBubble, IconBubble } from '@/components/visuals';
import {
  countCategoryUse,
  createCustomCategory,
  deleteCustomCategory,
  getCustomCategory,
  setBuiltInCategoryLook,
  updateCustomCategory,
} from '@/db/categories';
import { listPlans } from '@/db/plans';
import { useDb } from '@/db/provider';
import {
  builtInChanges,
  DEFAULT_CATEGORY_ICON,
  describeCategoryUse,
  firstFreeAccent,
  isCustomCategoryIcon,
  MAX_CATEGORY_NAME,
  validateCategoryDraft,
  type CategoryDraft,
} from '@/domain/categories';
import type { MaintenancePlan } from '@/domain/plan';
import { builtInDefaults, isBuiltInCategory, type BuiltInCategory } from '@/domain/service';
import { useAppState, useCategoryInfo } from '@/state/app-state';
import { announceCategoryCreated } from '@/state/category-events';
import { newIconRequest, onIconChosen } from '@/state/icon-events';
import { accentColor } from '@/theme/accents';
import { SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

export default function GroupScreen() {
  const { id, modulo } = useLocalSearchParams<{ id?: string; modulo?: string }>();
  const db = useDb();
  const palette = usePalette();
  const { refresh, categories, selectedVehicle, dataVersion } = useAppState();
  const categoryOf = useCategoryInfo();
  const builtInKey: BuiltInCategory | null = typeof id === 'string' && isBuiltInCategory(id) ? id : null;
  const editing = typeof id === 'string' && id.length > 0 && builtInKey === null;
  const [draft, setDraft] = useState<CategoryDraft>(() => {
    if (builtInKey) {
      const current = categoryOf(builtInKey);
      return { name: current.label, icon: current.icon, color: current.accent };
    }
    // Il primo colore che non usa nessun altro tuo gruppo (scelta dell'utente, P38).
    const used = categories.filter((c) => c.custom).map((c) => c.accent);
    return { name: '', icon: DEFAULT_CATEGORY_ICON, color: firstFreeAccent(used) };
  });
  const [errors, setErrors] = useState<Partial<Record<keyof CategoryDraft, string>>>({});
  const [use, setUse] = useState<{ services: number; plans: number } | null>(null);
  const [loaded, setLoaded] = useState(!editing);
  const [missing, setMissing] = useState(false);
  const [saving, setSaving] = useState(false);
  // `saving` cambia solo al prossimo disegno: due tocchi ravvicinati passerebbero entrambi.
  const locked = useRef(false);
  // Nome, colore o icona cambiati e non ancora salvati: Indietro chiede «Uscire senza salvare?».
  const [dirty, setDirty] = useState(false);
  useUnsavedGuard(dirty);
  // I lavori dell'auto scelta in questo gruppo (null = ancora da leggere).
  const [jobs, setJobs] = useState<MaintenancePlan[] | null>(null);
  const groupKey = builtInKey ?? (editing ? id : null);
  // «Scegli l'icona»: tornando qui, l'icona scelta si vede subito; si salva con il pulsante in fondo.
  const [iconRequest] = useState(newIconRequest);
  useEffect(
    () =>
      onIconChosen(iconRequest, (icon) => {
        if (!isCustomCategoryIcon(icon)) return;
        setDirty(true);
        setDraft((d) => ({ ...d, icon }));
        setErrors((e) => ({ ...e, icon: undefined }));
      }),
    [iconRequest],
  );

  useEffect(() => {
    if (!editing) return;
    let active = true;
    (async () => {
      const category = await getCustomCategory(db, id);
      if (!active) return;
      if (!category) {
        setMissing(true);
        return;
      }
      const info = categoryOf(category.id);
      setDraft({ name: category.name, icon: isCustomCategoryIcon(category.icon) ? category.icon : 'label', color: info.accent });
      setUse(await countCategoryUse(db, category.id));
      if (active) setLoaded(true);
    })();
    return () => {
      active = false;
    };
    // categoryOf cambia a ogni refresh: qui serve solo all'apertura.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, id, editing]);

  // Tornando da «Sposta» l'elenco si rilegge.
  useFocusEffect(
    useCallback(() => {
      if (!groupKey || !selectedVehicle) return;
      let active = true;
      listPlans(db, selectedVehicle.id).then(
        (plans) => active && setJobs(plans.filter((p) => p.category === groupKey)),
        () => active && setJobs([]),
      );
      return () => {
        active = false;
      };
      // dataVersion: ricarica dopo ogni modifica ai dati
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [db, groupKey, selectedVehicle?.id, dataVersion]),
  );

  const title = builtInKey ? 'Gruppo' : editing ? 'Modifica il gruppo' : 'Nuovo gruppo';

  if (missing) {
    return (
      <Screen>
        <Stack.Screen options={{ title }} />
        <AppText>Questo gruppo non esiste più.</AppText>
      </Screen>
    );
  }
  if (!loaded) return <Screen>{null}</Screen>;

  const defaults = builtInKey ? builtInDefaults(builtInKey) : null;
  const changed = defaults !== null && (draft.icon !== defaults.icon || draft.color !== defaults.accent);

  const save = async () => {
    if (saving || locked.current) return;
    if (builtInKey) {
      const result = builtInChanges(builtInKey, draft);
      if (!result.ok) {
        notify('Gruppo non salvato', result.error);
        return;
      }
      locked.current = true;
      setSaving(true);
      try {
        await setBuiltInCategoryLook(db, builtInKey, result.value);
        await refresh();
        allowExit();
        router.back();
      } catch (error) {
        notify('Gruppo non salvato', message(error));
        locked.current = false;
        setSaving(false);
      }
      return;
    }
    const result = validateCategoryDraft(draft, editing ? id : null);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    locked.current = true;
    setSaving(true);
    try {
      if (editing) {
        await updateCustomCategory(db, id, result.value);
        await refresh();
      } else {
        const key = await createCustomCategory(db, result.value);
        await refresh();
        if (typeof modulo === 'string' && modulo.length > 0) announceCategoryCreated(modulo, key);
      }
      allowExit();
      router.back();
    } catch (error) {
      notify('Gruppo non salvato', message(error));
      locked.current = false;
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!editing || saving) return;
    const name = draft.name.trim() || 'il gruppo';
    const total = use ? use.services + use.plans : 0;
    const ok = await confirm(
      'Eliminare il gruppo?',
      use && total > 0
        ? `«${name}» verrà eliminato: ${describeCategoryUse(use.services, use.plans)} ${total === 1 ? 'passa' : 'passano'} al gruppo «Altro». ` +
            "Non si perde nient'altro. L'operazione non si può annullare."
        : `«${name}» verrà eliminato. Non lo usa nessun intervento o lavoro.`,
      { confirmLabel: 'Elimina', destructive: true },
    );
    if (!ok) return;
    setSaving(true);
    try {
      await deleteCustomCategory(db, id);
      await refresh();
      allowExit();
      router.back();
    } catch (error) {
      notify('Eliminazione non riuscita', message(error));
      setSaving(false);
    }
  };

  const color = accentColor(draft.color, palette);
  const previewIcon: IconName = isCustomCategoryIcon(draft.icon) || draft.icon === defaults?.icon ? (draft.icon as IconName) : 'label';
  const chooseIcon = () =>
    router.push({
      pathname: '/piano/icona',
      params: { richiesta: iconRequest, icona: previewIcon, colore: color, per: 'gruppo' },
    });

  return (
    <Screen>
      <Stack.Screen options={{ title }} />
      <Card style={{ gap: SPACING.md }}>
        {builtInKey ? (
          <>
            <View style={styles.preview}>
              <IconBubble icon={previewIcon} color={color} size={48} />
              <AppText variant="subtitle" style={styles.flex} numberOfLines={2}>
                {draft.name}
              </AppText>
            </View>
            <AppText variant="caption">Il nome dei gruppi già pronti non si cambia: puoi scegliere il colore.</AppText>
          </>
        ) : (
          <View style={{ gap: SPACING.xs }}>
            <View style={styles.nameRow}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Cambia l'icona del gruppo"
                accessibilityHint="Apre la pagina con le icone"
                onPress={chooseIcon}
                hitSlop={8}
                style={({ pressed }) => [styles.iconButton, { opacity: pressed ? 0.7 : 1 }]}>
                <IconBubble icon={previewIcon} color={color} size={56} />
                <View style={[styles.editBadge, { backgroundColor: palette.surface, borderColor: palette.border }]}>
                  <Icon name="edit" size={14} color={palette.primary} />
                </View>
              </Pressable>
              <View style={styles.flex}>
                <TextField
                  label="Nome"
                  required
                  value={draft.name}
                  onChangeText={(name) => {
                    setDirty(true);
                    setDraft((d) => ({ ...d, name }));
                    setErrors((e) => ({ ...e, name: undefined }));
                  }}
                  error={errors.name}
                  placeholder="Es. Pulizia"
                  maxLength={MAX_CATEGORY_NAME}
                  hint={
                    editing
                      ? 'Il nuovo nome vale subito per tutti gli interventi e i lavori di questo gruppo. Le descrizioni già scritte restano come sono.'
                      : undefined
                  }
                />
              </View>
            </View>
            {errors.icon ? (
              <AppText variant="caption" color={palette.danger}>
                {errors.icon}
              </AppText>
            ) : null}
          </View>
        )}

        <View style={{ gap: SPACING.sm }}>
          <AppText variant="label">Colore del gruppo</AppText>
          <ColorPicker
            value={draft.color}
            onChange={(c) => {
              setDirty(true);
              setDraft((d) => ({ ...d, color: c }));
              setErrors((e) => ({ ...e, color: undefined }));
            }}
          />
          <AppText variant="caption">
            {draft.color === null
              ? builtInKey
                ? "Ora è grigio, come all'inizio."
                : 'Ora è grigio: scegli un colore.'
              : 'Vale per tutti i lavori e gli interventi di questo gruppo.'}
          </AppText>
          {errors.color ? (
            <AppText variant="caption" color={palette.danger}>
              {errors.color}
            </AppText>
          ) : null}
        </View>

      </Card>

      {groupKey && selectedVehicle && jobs !== null ? (
        <Card style={{ gap: SPACING.xs }}>
          <AppText variant="subtitle">{`Lavori di «${selectedVehicle.name}»`}</AppText>
          {jobs.length === 0 ? (
            <AppText variant="caption">Nessun lavoro di questa auto è in questo gruppo.</AppText>
          ) : (
            jobs.map((plan) => <JobLine key={plan.id} plan={plan} />)
          )}
          {jobs.length > 0 ? (
            <AppText variant="caption">
              «Sposta» porta il lavoro in un altro gruppo: prende il suo colore. Un’icona scelta da te resta.
            </AppText>
          ) : null}
        </Card>
      ) : null}

      {editing && use ? (
        <AppText variant="caption" style={styles.center}>{`Usato da: ${describeCategoryUse(use.services, use.plans)}.`}</AppText>
      ) : null}
      <SaveButton label={groupKey ? 'Salva' : 'Aggiungi il gruppo'} onPress={save} disabled={saving} />
      {builtInKey && defaults && changed ? (
        <Button
          label="Ripristina com'era"
          icon="undo"
          variant="secondary"
          onPress={() => {
            setDirty(true);
            setDraft((d) => ({ ...d, icon: defaults.icon, color: defaults.accent }));
          }}
          disabled={saving}
        />
      ) : null}
      {editing ? <Button label="Elimina il gruppo" icon="delete" variant="danger" onPress={remove} disabled={saving} /> : null}
    </Screen>
  );
}

/** Un lavoro del gruppo: toccandolo si apre, «Sposta» lo porta in un altro gruppo. */
function JobLine({ plan }: { plan: MaintenancePlan }) {
  const palette = usePalette();
  return (
    <View style={styles.job}>
      <Pressable
        accessibilityRole="button"
        onPress={() => router.push({ pathname: '/piano/[id]', params: { id: plan.id } })}
        android_ripple={{ color: palette.surfaceAlt }}
        style={styles.jobMain}>
        <CategoryBubble category={plan.category} templateItemKey={plan.templateItemKey} icon={plan.icon} size={36} />
        <AppText style={styles.flex} numberOfLines={2}>
          {plan.name}
        </AppText>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Sposta ${plan.name} in un altro gruppo`}
        onPress={() => router.push({ pathname: '/impostazioni/sposta', params: { piano: plan.id } })}
        style={styles.move}>
        <AppText color={palette.primary} style={styles.moveText}>
          Sposta
        </AppText>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  preview: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  // L'icona accanto al nome, come nel modulo del lavoro: toccandola si apre «Scegli l'icona».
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
  center: { textAlign: 'center' },
  job: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  jobMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: SPACING.md, paddingVertical: SPACING.xs, minHeight: 48 },
  move: { minHeight: 48, minWidth: 64, alignItems: 'center', justifyContent: 'center', paddingHorizontal: SPACING.sm },
  moveText: { fontWeight: '600' },
});
