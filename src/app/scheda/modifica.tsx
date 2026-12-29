/** Le caselle della scheda tecnica (SPEC P124): tutte facoltative, quelle vuote non si vedranno. */
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { notify, notifyCheckData } from '@/components/confirm';
import { AppText, Card, SaveButton, Screen, TextField } from '@/components/ui';
import { allowExit, useUnsavedGuard } from '@/components/unsaved';
import { useDb } from '@/db/provider';
import { getVehicleSpecs, saveVehicleSpecs } from '@/db/vehicles';
import {
  MAX_SPEC_NOTES,
  MAX_SPEC_TEXT,
  SPEC_FIELDS,
  specErrorText,
  specsDraft,
  validateSpecs,
  type SpecField,
  type SpecsDraft,
} from '@/domain/vehicle-specs';
import { useAppState } from '@/state/app-state';
import { SPACING } from '@/theme/colors';

export default function EditSpecsScreen() {
  const { vehicleId } = useLocalSearchParams<{ vehicleId: string }>();
  const db = useDb();
  const { refresh } = useAppState();
  const [draft, setDraft] = useState<SpecsDraft | null>(null);
  const [errors, setErrors] = useState<Partial<Record<SpecField, string>>>({});
  const [saving, setSaving] = useState(false);
  // `saving` cambia solo al prossimo disegno: due tocchi ravvicinati passerebbero entrambi.
  const locked = useRef(false);
  const [dirty, setDirty] = useState(false);
  useUnsavedGuard(dirty);

  useEffect(() => {
    let active = true;
    getVehicleSpecs(db, vehicleId)
      .then((specs) => {
        if (active) setDraft(specsDraft(specs));
      })
      .catch((e) => notify('Operazione non riuscita', e instanceof Error ? e.message : String(e)));
    return () => {
      active = false;
    };
  }, [db, vehicleId]);

  if (!draft) return <Screen>{null}</Screen>;

  const save = async () => {
    if (locked.current) return;
    const result = validateSpecs(draft);
    if (!result.ok) {
      setErrors(result.errors);
      notifyCheckData(...Object.entries(result.errors).map(([name, error]) => specErrorText(name as SpecField, error)));
      return;
    }
    let written = false;
    locked.current = true;
    setSaving(true);
    try {
      await saveVehicleSpecs(db, vehicleId, result.value);
      written = true;
      await refresh();
      allowExit();
      setDirty(false);
      router.back();
    } catch (e) {
      notify('Salvataggio non riuscito', e instanceof Error ? e.message : String(e));
    } finally {
      // Scritto: resta spento finché la pagina non si chiude.
      if (!written) {
        locked.current = false;
        setSaving(false);
      }
    }
  };

  const field = (name: SpecField, capitals = false) => {
    const { label, placeholder, range } = SPEC_FIELDS[name];
    return (
      <View key={name} style={styles.flex}>
        <TextField
          label={label}
          value={draft[name]}
          onChangeText={(text) => {
            setDirty(true);
            setDraft((prev) => (prev ? { ...prev, [name]: text } : prev));
            setErrors((prev) => ({ ...prev, [name]: undefined }));
          }}
          error={errors[name]}
          placeholder={placeholder}
          keyboardType={range ? (range.decimals ? 'decimal-pad' : 'number-pad') : undefined}
          autoCapitalize={capitals ? 'characters' : 'sentences'}
          maxLength={name === 'notes' ? MAX_SPEC_NOTES : MAX_SPEC_TEXT}
          multiline={name === 'notes'}
        />
      </View>
    );
  };
  const pair = (a: SpecField, b: SpecField, capitals = false) => (
    <View style={styles.pair}>
      {field(a, capitals)}
      {field(b, capitals)}
    </View>
  );

  return (
    <Screen>
      <AppText>Scrivi solo quello che sai: le caselle vuote non si vedranno.</AppText>

      <Card style={styles.card}>
        <AppText variant="subtitle">Gomme</AppText>
        {field('tyreSummer', true)}
        {field('tyreWinter', true)}
        <View style={styles.pressure}>
          <AppText variant="label">Pressione</AppText>
          {pair('pressureFront', 'pressureRear')}
          <AppText variant="caption">
            La trovi sull&apos;etichetta nella portiera o nel libretto. Se con le invernali cambia, scrivilo nelle note.
          </AppText>
        </View>
      </Card>

      <Card style={styles.card}>
        <AppText variant="subtitle">Olio motore</AppText>
        {field('oilType', true)}
        {field('oilLiters')}
      </Card>

      <Card style={styles.card}>
        <AppText variant="subtitle">Batteria</AppText>
        {pair('batteryAh', 'batteryA')}
        <AppText variant="caption">Sono i numeri scritti sull&apos;etichetta della batteria.</AppText>
      </Card>

      <Card style={styles.card}>
        <AppText variant="subtitle">Lampadine</AppText>
        {pair('bulbLow', 'bulbHigh', true)}
        {pair('bulbPosition', 'bulbIndicator', true)}
        {pair('bulbStop', 'bulbReverse', true)}
        {pair('bulbPlate', 'bulbFog', true)}
      </Card>

      <Card style={styles.card}>
        <AppText variant="subtitle">Spazzole tergicristallo</AppText>
        {pair('wiperDriver', 'wiperPassenger')}
        {field('wiperRear')}
      </Card>

      <Card style={styles.card}>{field('notes')}</Card>

      <SaveButton label={saving ? 'Salvataggio…' : 'Salva'} onPress={save} disabled={saving} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { gap: SPACING.lg },
  pair: { flexDirection: 'row', gap: SPACING.md },
  pressure: { gap: SPACING.sm },
  flex: { flex: 1 },
});
