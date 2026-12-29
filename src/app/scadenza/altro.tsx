/**
 * «Altro…» da «+ Nuova scadenza» (scelta dell'utente del 17/12/2026): una cosa che non è in lista.
 * Si scrive cos'è, poi «Quando te la ricordo?»: un giorno preciso (es. abbonamento autostrada) o
 * ogni tot mesi o km (es. filtro abitacolo). La logica è in domain/new-deadline.ts (validateOtherDraft).
 * L'icona accanto al nome si cambia toccandola (P122): senza una scelta, il calendario o l'icona del gruppo.
 */
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { notify, notifyCheckData } from '@/components/confirm';
import { DateField } from '@/components/date-field';
import { IconChoice, useIconChoice } from '@/components/icon-choice';
import { AppText, Card, ChoiceField, SaveButton, Screen, TextField } from '@/components/ui';
import { allowExit, useUnsavedGuard } from '@/components/unsaved';
import { createDeadline } from '@/db/deadlines';
import { listReadings } from '@/db/odometer';
import { createPlan } from '@/db/plans';
import { useDb } from '@/db/provider';
import { today } from '@/domain/clock';
import { EMPTY_OTHER, validateOtherDraft, type OtherDraft, type OtherField, type OtherWhen } from '@/domain/new-deadline';
import { visibleCategories, type ServiceCategory } from '@/domain/service';
import { useAppState, useCategoryInfo } from '@/state/app-state';
import { accentColor, ADMIN_ICONS, adminColor } from '@/theme/accents';
import { SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

const WHEN_OPTIONS: { value: OtherWhen; label: string }[] = [
  { value: 'giorno', label: 'Un giorno preciso' },
  { value: 'ripete', label: 'Ogni tot mesi o km' },
];

export default function OtherDeadlineScreen() {
  const db = useDb();
  const { categories, selectedVehicle, refresh } = useAppState();
  const [draft, setDraft] = useState<OtherDraft>(EMPTY_OTHER);
  const [errors, setErrors] = useState<Partial<Record<OtherField, string>>>({});
  const [saving, setSaving] = useState(false);
  // `saving` cambia solo al prossimo disegno: due tocchi ravvicinati passerebbero entrambi.
  const locked = useRef(false);
  const [dirty, setDirty] = useState(false);
  useUnsavedGuard(dirty);
  const palette = usePalette();
  const categoryOf = useCategoryInfo();
  // «Ogni tot mesi o km» è un lavoro: icona di partenza e colore sono del gruppo.
  const group = draft.when === 'ripete' ? categoryOf(draft.category) : null;
  const iconChoice = useIconChoice({
    saved: null,
    start: group ? group.icon : ADMIN_ICONS.altro,
    color: group ? accentColor(group.accent, palette) : adminColor('altro', palette),
    owner: 'scadenza',
    onPicked: () => setDirty(true),
  });

  if (!selectedVehicle) {
    return (
      <Screen>
        <AppText>Nessuna auto attiva: aggiungine una dalla Home.</AppText>
      </Screen>
    );
  }
  const vehicleId = selectedVehicle.id;
  const categoryOptions = visibleCategories(categories, 'altro', selectedVehicle.fuelType).map((c) => ({
    value: c.key,
    label: c.label,
  }));

  const update = <K extends OtherField>(field: K, value: OtherDraft[K]) => {
    setDirty(true);
    setDraft((prev) => ({ ...prev, [field]: value }));
    setErrors((prev) => ({ ...prev, [field]: undefined }));
  };

  const save = async () => {
    if (locked.current) return;
    let written = false;
    locked.current = true;
    setSaving(true);
    try {
      const readings = draft.when === 'ripete' ? await listReadings(db, vehicleId) : [];
      const result = validateOtherDraft(draft, { today: today(), readings });
      if (!result.ok) {
        setErrors(result.errors);
        notifyCheckData(...Object.values(result.errors));
        return;
      }
      const icon = iconChoice.toStore;
      if (result.kind === 'deadline') await createDeadline(db, vehicleId, { ...result.value, icon });
      else await createPlan(db, vehicleId, { ...result.value, icon });
      written = true;
      await refresh();
      allowExit();
      setDirty(false);
      router.dismissTo('/scadenze');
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

  return (
    <Screen>
      <AppText variant="caption">{`Auto: ${selectedVehicle.name}. I campi con * sono obbligatori.`}</AppText>
      <Card style={{ gap: SPACING.lg }}>
        <IconChoice choice={iconChoice}>
          <TextField
            label="Che cos'è"
            required
            value={draft.name}
            onChangeText={(t) => update('name', t)}
            error={errors.name}
            placeholder="Es. Abbonamento autostrada"
            maxLength={60}
          />
        </IconChoice>
        <ChoiceField<OtherWhen>
          label="Quando te la ricordo?"
          required
          options={WHEN_OPTIONS}
          value={draft.when}
          onChange={(v) => update('when', v)}
          error={errors.when}
        />
      </Card>

      {draft.when === 'giorno' ? (
        <Card style={{ gap: SPACING.lg }}>
          <DateField
            label="Data"
            value={draft.date}
            onChange={(v) => update('date', v)}
            error={errors.date}
            hint='Se non la sai ancora, lascia vuoto: resta «da completare».'
          />
          <TextField
            label="Si ripete ogni quanti mesi"
            value={draft.repeatMonthsText}
            onChangeText={(t) => update('repeatMonthsText', t)}
            error={errors.repeatMonthsText}
            keyboardType="number-pad"
            placeholder="Facoltativo, es. 12"
            hint="Lascia vuoto se non si ripete."
            maxLength={3}
          />
        </Card>
      ) : null}

      {draft.when === 'ripete' ? (
        <Card style={{ gap: SPACING.lg }}>
          <View style={styles.pair}>
            <View style={styles.flex}>
              <TextField
                label="Ogni quanti mesi"
                value={draft.intervalMonthsText}
                onChangeText={(t) => update('intervalMonthsText', t)}
                error={errors.intervalMonthsText}
                keyboardType="number-pad"
                placeholder="Es. 12"
                maxLength={3}
              />
            </View>
            <View style={styles.flex}>
              <TextField
                label="Ogni quanti km"
                value={draft.intervalKmText}
                onChangeText={(t) => update('intervalKmText', t)}
                error={errors.intervalKmText}
                keyboardType="number-pad"
                placeholder="Es. 15000"
                maxLength={7}
              />
            </View>
          </View>
          <AppText variant="caption">Basta uno dei due. Se li scrivi entrambi, vale quello che arriva prima.</AppText>
          <DateField
            label="L'ultima volta"
            value={draft.lastDate}
            onChange={(v) => update('lastDate', v)}
            maximumDate={today()}
            error={errors.lastDate}
            hint="Facoltativa: se non la sai, la scadenza parte dal prossimo intervento in cui la spunti."
          />
          {draft.lastDate && draft.intervalKmText.trim() ? (
            <TextField
              label="Km di quel giorno"
              required
              value={draft.lastKmText}
              onChangeText={(t) => update('lastKmText', t)}
              error={errors.lastKmText}
              keyboardType="number-pad"
              placeholder="Es. 52000"
              maxLength={7}
            />
          ) : null}
          <ChoiceField<ServiceCategory>
            label="Gruppo"
            options={categoryOptions}
            value={draft.category}
            onChange={(v) => update('category', v)}
            hint="Il colore viene dal gruppo."
          />
        </Card>
      ) : null}

      <SaveButton label={saving ? 'Salvataggio…' : 'Salva'} onPress={save} disabled={saving} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  pair: { flexDirection: 'row', gap: SPACING.md },
  flex: { flex: 1 },
});
