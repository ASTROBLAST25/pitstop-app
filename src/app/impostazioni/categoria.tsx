/**
 * Una categoria di interventi e piani (v1.1, SPEC.md §6.2 "Categorie", P36 e P38).
 *
 * - Senza parametro `id`: categoria nuova, con il primo colore che non usa nessun'altra tua
 *   categoria. Con `modulo` (dal "+ Nuova" di un modulo: il suo numero di richiesta) dopo il
 *   salvataggio quel modulo la sceglie da solo.
 * - Una tua categoria (`id` "c_…"): nome, icona e colore; "Elimina" (interventi e piani → "Altro").
 * - Una categoria già pronta: solo icona e colore (il nome resta) e "Ripristina com'era".
 */
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { confirm, notify } from '@/components/confirm';
import { AppText, Button, Card, Icon, Screen, TextField, type IconName } from '@/components/ui';
import { IconBubble } from '@/components/visuals';
import {
  countCategoryUse,
  createCustomCategory,
  deleteCustomCategory,
  getCustomCategory,
  setBuiltInCategoryLook,
  updateCustomCategory,
} from '@/db/categories';
import { useDb } from '@/db/provider';
import {
  builtInChanges,
  CATEGORY_ICON_GROUPS,
  DEFAULT_CATEGORY_ICON,
  describeCategoryUse,
  firstFreeAccent,
  isCustomCategoryIcon,
  MAX_CATEGORY_NAME,
  validateCategoryDraft,
  type CategoryDraft,
} from '@/domain/categories';
import { builtInDefaults, isBuiltInCategory, type BuiltInCategory } from '@/domain/service';
import { useAppState, useCategoryInfo } from '@/state/app-state';
import { announceCategoryCreated } from '@/state/category-events';
import { accentColor } from '@/theme/accents';
import { ACCENT_CHOICES, RADIUS, SPACING, type AccentName } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

export default function CategoryScreen() {
  const { id, modulo } = useLocalSearchParams<{ id?: string; modulo?: string }>();
  const db = useDb();
  const palette = usePalette();
  const { refresh, categories } = useAppState();
  const categoryOf = useCategoryInfo();
  const builtInKey: BuiltInCategory | null = typeof id === 'string' && isBuiltInCategory(id) ? id : null;
  const editing = typeof id === 'string' && id.length > 0 && builtInKey === null;
  const [draft, setDraft] = useState<CategoryDraft>(() => {
    if (builtInKey) {
      const current = categoryOf(builtInKey);
      return { name: current.label, icon: current.icon, color: current.accent };
    }
    // Il primo colore che non usa nessun'altra tua categoria (scelta dell'utente, P38).
    const used = categories.filter((c) => c.custom).map((c) => c.accent);
    return { name: '', icon: DEFAULT_CATEGORY_ICON, color: firstFreeAccent(used) };
  });
  const [errors, setErrors] = useState<Partial<Record<keyof CategoryDraft, string>>>({});
  const [use, setUse] = useState<{ services: number; plans: number } | null>(null);
  const [loaded, setLoaded] = useState(!editing);
  const [missing, setMissing] = useState(false);
  const [saving, setSaving] = useState(false);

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

  const title = builtInKey ? 'Categoria pronta' : editing ? 'Modifica categoria' : 'Nuova categoria';

  if (missing) {
    return (
      <Screen>
        <Stack.Screen options={{ title }} />
        <AppText>Questa categoria non esiste più.</AppText>
      </Screen>
    );
  }
  if (!loaded) return <Screen>{null}</Screen>;

  const defaults = builtInKey ? builtInDefaults(builtInKey) : null;
  const changed = defaults !== null && (draft.icon !== defaults.icon || draft.color !== defaults.accent);
  // L'icona di partenza di una categoria pronta (es. il fulmine di Candele) può non essere tra
  // quelle proposte: in quel caso compare in un gruppo a parte, per poterla riscegliere.
  const groups =
    defaults && !isCustomCategoryIcon(defaults.icon)
      ? [{ title: 'Di partenza', icons: [{ icon: defaults.icon, label: 'di partenza' }] }, ...CATEGORY_ICON_GROUPS]
      : CATEGORY_ICON_GROUPS;

  const save = async () => {
    if (saving) return;
    if (builtInKey) {
      const result = builtInChanges(builtInKey, draft);
      if (!result.ok) {
        notify('Categoria non salvata', result.error);
        return;
      }
      setSaving(true);
      try {
        await setBuiltInCategoryLook(db, builtInKey, result.value);
        await refresh();
        router.back();
      } catch (error) {
        notify('Categoria non salvata', message(error));
        setSaving(false);
      }
      return;
    }
    const result = validateCategoryDraft(draft, editing ? id : null);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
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
      router.back();
    } catch (error) {
      notify('Categoria non salvata', message(error));
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!editing || saving) return;
    const name = draft.name.trim() || 'la categoria';
    const total = use ? use.services + use.plans : 0;
    const ok = await confirm(
      'Eliminare la categoria?',
      use && total > 0
        ? `«${name}» verrà eliminata: ${describeCategoryUse(use.services, use.plans)} ${total === 1 ? 'passa' : 'passano'} alla categoria «Altro». ` +
            "Non si perde nient'altro. L'operazione non si può annullare."
        : `«${name}» verrà eliminata. Non la usa nessun intervento o manutenzione.`,
      { confirmLabel: 'Elimina', destructive: true },
    );
    if (!ok) return;
    setSaving(true);
    try {
      await deleteCustomCategory(db, id);
      await refresh();
      router.back();
    } catch (error) {
      notify('Eliminazione non riuscita', message(error));
      setSaving(false);
    }
  };

  const color = accentColor(draft.color, palette);
  const previewIcon: IconName = isCustomCategoryIcon(draft.icon) || draft.icon === defaults?.icon ? (draft.icon as IconName) : 'label';

  return (
    <Screen>
      <Stack.Screen options={{ title }} />
      <Card style={{ gap: SPACING.md }}>
        <View style={styles.preview}>
          <IconBubble icon={previewIcon} color={color} size={48} />
          <AppText variant="subtitle" style={styles.flex} numberOfLines={2}>
            {draft.name.trim() || 'Nome della categoria'}
          </AppText>
        </View>
        {builtInKey ? (
          <AppText variant="caption">
            Il nome delle categorie già pronte non si cambia: puoi scegliere l&apos;icona e il colore.
          </AppText>
        ) : (
          <TextField
            label="Nome"
            required
            value={draft.name}
            onChangeText={(name) => {
              setDraft((d) => ({ ...d, name }));
              setErrors((e) => ({ ...e, name: undefined }));
            }}
            error={errors.name}
            placeholder="Es. Lavaggio"
            maxLength={MAX_CATEGORY_NAME}
            hint={
              editing
                ? 'Il nuovo nome vale subito per tutti gli interventi e le manutenzioni di questa categoria. Le descrizioni già scritte restano come sono.'
                : undefined
            }
          />
        )}

        <View style={{ gap: SPACING.sm }}>
          <AppText variant="label">Colore</AppText>
          <View style={styles.colors}>
            {ACCENT_CHOICES.map((choice) => (
              <ColorChoice
                key={choice.name}
                name={choice.name}
                label={choice.label}
                selected={draft.color === choice.name}
                onPress={() => {
                  setDraft((d) => ({ ...d, color: choice.name }));
                  setErrors((e) => ({ ...e, color: undefined }));
                }}
              />
            ))}
          </View>
          {draft.color === null ? (
            <AppText variant="caption">{builtInKey ? 'Ora è grigia, come all\'inizio.' : 'Ora è grigia: scegli un colore.'}</AppText>
          ) : null}
          {errors.color ? (
            <AppText variant="caption" color={palette.danger}>
              {errors.color}
            </AppText>
          ) : null}
        </View>

        <View style={{ gap: SPACING.sm }}>
          <AppText variant="label">Icona</AppText>
          {groups.map((group) => (
            <View key={group.title} style={{ gap: SPACING.xs }}>
              <AppText variant="caption">{group.title}</AppText>
              <View style={styles.icons}>
                {group.icons.map(({ icon, label }) => {
                  const selected = icon === draft.icon;
                  return (
                    <Pressable
                      key={icon}
                      accessibilityRole="radio"
                      accessibilityLabel={`Icona ${label}`}
                      accessibilityState={{ selected }}
                      onPress={() => {
                        setDraft((d) => ({ ...d, icon }));
                        setErrors((e) => ({ ...e, icon: undefined }));
                      }}
                      style={[
                        styles.iconChoice,
                        { borderColor: selected ? color : 'transparent', backgroundColor: selected ? palette.surfaceAlt : undefined },
                      ]}>
                      <IconBubble icon={icon} color={selected ? color : palette.textSecondary} size={40} />
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ))}
          {errors.icon ? (
            <AppText variant="caption" color={palette.danger}>
              {errors.icon}
            </AppText>
          ) : null}
        </View>
      </Card>

      {editing && use ? (
        <AppText variant="caption" style={styles.center}>{`Usata da: ${describeCategoryUse(use.services, use.plans)}.`}</AppText>
      ) : null}
      <Button label={builtInKey || editing ? 'Salva' : 'Aggiungi la categoria'} icon="check" onPress={save} disabled={saving} />
      {builtInKey && defaults && changed ? (
        <Button
          label="Ripristina com'era"
          icon="undo"
          variant="secondary"
          onPress={() => setDraft((d) => ({ ...d, icon: defaults.icon, color: defaults.accent }))}
          disabled={saving}
        />
      ) : null}
      {editing ? <Button label="Elimina la categoria" icon="delete" variant="danger" onPress={remove} disabled={saving} /> : null}
    </Screen>
  );
}

/** Un cerchio pieno del colore; quello scelto ha il segno di spunta e un anello. */
function ColorChoice({ name, label, selected, onPress }: { name: AccentName; label: string; selected: boolean; onPress: () => void }) {
  const palette = usePalette();
  const color = palette.accents[name];
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={`Colore ${label}`}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.colorRing, { borderColor: selected ? color : 'transparent' }]}>
      <View style={[styles.colorDot, { backgroundColor: color }]}>
        {selected ? <Icon name="check" size={20} color={palette.surface} /> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  preview: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  flex: { flex: 1 },
  center: { textAlign: 'center' },
  colors: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs },
  colorRing: { borderWidth: 2, borderRadius: 24, padding: 3 },
  colorDot: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  icons: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs },
  iconChoice: { borderWidth: 2, borderRadius: RADIUS.lg, padding: 4 },
});
