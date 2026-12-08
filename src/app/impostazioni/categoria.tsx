/**
 * Nuova categoria o modifica di una tua categoria (v1.1, SPEC.md §6.2 "Categorie", P36):
 * nome e icona; per una categoria che esiste già anche "Elimina" (interventi e piani → "Altro").
 * Senza parametro `id` crea una categoria nuova.
 */
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { confirm, notify } from '@/components/confirm';
import { AppText, Button, Card, Screen, TextField } from '@/components/ui';
import { IconBubble } from '@/components/visuals';
import {
  countCategoryUse,
  createCustomCategory,
  deleteCustomCategory,
  getCustomCategory,
  updateCustomCategory,
} from '@/db/categories';
import { useDb } from '@/db/provider';
import {
  CUSTOM_CATEGORY_ICONS,
  describeCategoryUse,
  isCustomCategoryIcon,
  MAX_CATEGORY_NAME,
  validateCategoryDraft,
  type CategoryDraft,
} from '@/domain/categories';
import { useAppState } from '@/state/app-state';
import { RADIUS, SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

export default function CategoryScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const db = useDb();
  const palette = usePalette();
  const { refresh } = useAppState();
  const editing = typeof id === 'string' && id.length > 0;
  const [draft, setDraft] = useState<CategoryDraft>({ name: '', icon: CUSTOM_CATEGORY_ICONS[0] });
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
      setDraft({ name: category.name, icon: isCustomCategoryIcon(category.icon) ? category.icon : 'label' });
      setUse(await countCategoryUse(db, category.id));
      if (active) setLoaded(true);
    })();
    return () => {
      active = false;
    };
  }, [db, id, editing]);

  const title = editing ? 'Modifica categoria' : 'Nuova categoria';

  if (missing) {
    return (
      <Screen>
        <Stack.Screen options={{ title }} />
        <AppText>Questa categoria non esiste più.</AppText>
      </Screen>
    );
  }
  if (!loaded) return <Screen>{null}</Screen>;

  const save = async () => {
    if (saving) return;
    const result = validateCategoryDraft(draft, editing ? id : null);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setSaving(true);
    try {
      if (editing) await updateCustomCategory(db, id, result.value);
      else await createCustomCategory(db, result.value);
      await refresh();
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
        : `«${name}» verrà eliminata. Non la usa nessun intervento o piano.`,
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

  return (
    <Screen>
      <Stack.Screen options={{ title }} />
      <Card style={{ gap: SPACING.md }}>
        <View style={styles.preview}>
          <IconBubble icon={isCustomCategoryIcon(draft.icon) ? draft.icon : 'label'} color={palette.muted} size={48} />
          <AppText variant="subtitle" style={styles.flex} numberOfLines={2}>
            {draft.name.trim() || 'Nome della categoria'}
          </AppText>
        </View>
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
              ? 'Il nuovo nome vale subito per tutti gli interventi e i piani di questa categoria. Le descrizioni già scritte restano come sono.'
              : undefined
          }
        />
        <View style={{ gap: SPACING.sm }}>
          <AppText variant="label">Icona</AppText>
          <View style={styles.icons}>
            {CUSTOM_CATEGORY_ICONS.map((icon) => {
              const selected = icon === draft.icon;
              return (
                <Pressable
                  key={icon}
                  accessibilityRole="radio"
                  accessibilityLabel={`Icona ${icon.replace(/_/g, ' ')}`}
                  accessibilityState={{ selected }}
                  onPress={() => {
                    setDraft((d) => ({ ...d, icon }));
                    setErrors((e) => ({ ...e, icon: undefined }));
                  }}
                  style={[
                    styles.iconChoice,
                    { borderColor: selected ? palette.primary : 'transparent', backgroundColor: selected ? palette.surfaceAlt : undefined },
                  ]}>
                  <IconBubble icon={icon} color={selected ? palette.primary : palette.textSecondary} size={40} />
                </Pressable>
              );
            })}
          </View>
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
      <Button label={editing ? 'Salva' : 'Aggiungi la categoria'} icon="check" onPress={save} disabled={saving} />
      {editing ? <Button label="Elimina la categoria" icon="delete" variant="danger" onPress={remove} disabled={saving} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  preview: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  flex: { flex: 1 },
  center: { textAlign: 'center' },
  icons: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs },
  iconChoice: { borderWidth: 2, borderRadius: RADIUS.lg, padding: 4 },
});
