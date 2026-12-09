/**
 * Modulo del rifornimento, per crearne uno nuovo o modificarlo (SPEC.md §6.2, S10; §7.6).
 *
 * - Data proposta: oggi. Km vuoti e obbligatori (i km del rifornimento contano per i consumi:
 *   meglio leggerli sul contachilometri che riusare quelli attuali); sotto si mostra l'ultimo dato.
 * - Carburante: solo per le auto bifuel (GPL o benzina, proposto l'ultimo usato).
 * - Prezzo al litro calcolato mentre si scrive; se è insolito (fuori da 0,30–4,00 €/l) si chiede conferma.
 * - "Pieno" spuntato di serie (SPEC.md §12, P20).
 * - I km vengono controllati rispetto alle altre letture (§7.1).
 * - In modifica c'è anche "Elimina".
 */
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { checkFuelKm, deleteFuelEntry, lastUsedFuel, listStations, saveFuelEntry } from '@/db/fuel';
import { getCurrentKm } from '@/db/odometer';
import { useDb } from '@/db/provider';
import { today } from '@/domain/clock';
import {
  defaultFuel,
  formatPricePerLiter,
  FUEL_KIND_LABELS,
  fuelKindsFor,
  isSuspiciousPrice,
  parseLitersInput,
  validateFuelDraft,
  type FuelDraft,
  type FuelEntry,
  type FuelField,
  type FuelKind,
} from '@/domain/fuel';
import { formatDate, formatKm, groupThousands, parseEuroInput } from '@/domain/format';
import { filterWorkshopSuggestions } from '@/domain/service';
import type { FuelType } from '@/domain/vehicle';
import { RADIUS, SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

import { confirm, notify } from './confirm';
import { DateField } from './date-field';
import { AppText, Button, Card, CheckRow, ChoiceField, TextField } from './ui';
import { allowExit, useUnsavedGuard } from './unsaved';

type Props =
  | { mode: 'create'; vehicleId: string; vehicleFuel: FuelType; onSaved: (id: string) => void }
  | { mode: 'edit'; entry: FuelEntry; vehicleFuel: FuelType; onSaved: (id: string) => void; onDeleted: () => void };

/** 3512 → "35,12"; 2850 → "28,50". */
function decimalText(hundredths: number): string {
  return (hundredths / 100).toFixed(2).replace('.', ',');
}

function initialDraft(props: Props): FuelDraft {
  if (props.mode === 'create') {
    return {
      date: today(),
      kmText: '',
      fuel: defaultFuel(props.vehicleFuel, null),
      litersText: '',
      totalText: '',
      isFull: true,
      missedPrevious: false,
      station: '',
      notes: '',
    };
  }
  const e = props.entry;
  return {
    date: e.date,
    kmText: String(e.km),
    fuel: e.fuel,
    litersText: decimalText(e.litersCl),
    totalText: decimalText(e.totalCents),
    isFull: e.isFull,
    missedPrevious: e.missedPrevious,
    station: e.station ?? '',
    notes: e.notes ?? '',
  };
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function FuelForm(props: Props) {
  const db = useDb();
  const palette = usePalette();
  const vehicleId = props.mode === 'create' ? props.vehicleId : props.entry.vehicleId;
  const entryId = props.mode === 'edit' ? props.entry.id : null;

  const [draft, setDraft] = useState<FuelDraft>(() => initialDraft(props));
  const [errors, setErrors] = useState<Partial<Record<FuelField, string>>>({});
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  useUnsavedGuard(dirty);
  const [stations, setStations] = useState<string[]>([]);
  const [stationFocused, setStationFocused] = useState(false);
  const [lastKm, setLastKm] = useState<{ km: number; date: string } | null>(null);
  const [fuelTouched, setFuelTouched] = useState(props.mode === 'edit');

  // Carburanti ammessi: quelli del veicolo, più quello già salvato (se il veicolo nel frattempo è cambiato).
  const kinds = fuelKindsFor(props.vehicleFuel);
  const allowedFuels: FuelKind[] =
    props.mode === 'edit' && !kinds.includes(props.entry.fuel) ? [...kinds, props.entry.fuel] : kinds;

  useEffect(() => {
    listStations(db).then(setStations, () => setStations([]));
    getCurrentKm(db, vehicleId).then(setLastKm, () => setLastKm(null));
  }, [db, vehicleId]);

  // Auto bifuel: si propone l'ultimo carburante usato, finché l'utente non sceglie.
  useEffect(() => {
    if (props.mode !== 'create' || fuelTouched) return;
    let active = true;
    lastUsedFuel(db, vehicleId).then((last) => {
      if (active && !fuelTouched) setDraft((prev) => ({ ...prev, fuel: defaultFuel(props.vehicleFuel, last) }));
    });
    return () => {
      active = false;
    };
  }, [db, vehicleId, props.mode, props.vehicleFuel, fuelTouched]);

  const update = <K extends FuelField>(field: K, value: FuelDraft[K]) => {
    setDirty(true);
    setDraft((prev) => ({ ...prev, [field]: value }));
    setErrors((prev) => ({ ...prev, [field]: undefined }));
  };

  const litersCl = parseLitersInput(draft.litersText);
  const totalCents = parseEuroInput(draft.totalText);
  const price =
    litersCl !== null && litersCl > 0 && totalCents !== null && totalCents > 0
      ? formatPricePerLiter(totalCents, litersCl)
      : null;

  const save = async () => {
    if (saving) return;
    const result = validateFuelDraft(draft, { today: today(), allowedFuels });
    if (!result.ok) {
      setErrors(result.errors);
      notify('Controlla i dati', 'Alcuni campi non sono validi: sono segnati in rosso.', 'warning');
      return;
    }
    const input = result.value;
    setSaving(true);
    try {
      const check = await checkFuelKm(db, vehicleId, { date: input.date, km: input.km }, entryId, today());
      if (!check.ok) {
        setErrors({ kmText: check.message });
        notify('Km non coerenti', check.message, 'warning');
        return;
      }
      if (check.suspicious) {
        const { previous, kmPerDay } = check.suspicious;
        const proceed = await confirm(
          'Sei sicuro dei km?',
          `Il ${formatDate(previous.date)} risultavano ${formatKm(previous.km)}: sarebbero ${groupThousands(Math.round(kmPerDay))} km al giorno. Controlla di non aver scritto una cifra in più.`,
          { confirmLabel: 'Sì, sono giusti', tone: 'warning' },
        );
        if (!proceed) return;
      }
      if (isSuspiciousPrice(input.totalCents, input.litersCl)) {
        const proceed = await confirm(
          'Sei sicuro di litri e importo?',
          `Il prezzo risulta ${formatPricePerLiter(input.totalCents, input.litersCl)}, un valore insolito. Controlla di non aver scambiato i litri con l'importo o scritto una cifra in più.`,
          { confirmLabel: 'Sì, sono giusti', tone: 'warning' },
        );
        if (!proceed) return;
      }
      const id = await saveFuelEntry(db, { id: entryId, vehicleId, input });
      allowExit();
      setDirty(false);
      props.onSaved(id);
    } catch (error) {
      notify('Salvataggio non riuscito', errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (props.mode !== 'edit' || saving) return;
    const ok = await confirm(
      'Eliminare il rifornimento?',
      `Il rifornimento del ${formatDate(props.entry.date)} verrà cancellato, insieme alla sua lettura dei km. L'operazione non si può annullare.`,
      { confirmLabel: 'Elimina', destructive: true },
    );
    if (!ok) return;
    setSaving(true);
    try {
      await deleteFuelEntry(db, props.entry.id);
      allowExit();
      setDirty(false);
      props.onDeleted();
    } catch (error) {
      notify('Eliminazione non riuscita', errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const isPastDate = draft.date !== null && draft.date !== today();
  const kmHint = isPastDate
    ? `Scrivi i km che segnava il contachilometri il ${formatDate(draft.date as string)}.`
    : 'Leggili sul contachilometri: servono per calcolare i consumi.';
  const lastKmHint =
    props.mode === 'create' && lastKm ? ` Ultimo dato: ${formatKm(lastKm.km)} il ${formatDate(lastKm.date)}.` : '';
  const suggestions = stationFocused ? filterWorkshopSuggestions(stations, draft.station) : [];

  return (
    <View style={{ gap: SPACING.lg }}>
      <Card style={{ gap: SPACING.lg }}>
        <DateField
          label="Data"
          required
          clearable={false}
          value={draft.date}
          onChange={(v) => update('date', v)}
          maximumDate={today()}
          error={errors.date}
        />
        <TextField
          label="Km"
          required
          value={draft.kmText}
          onChangeText={(t) => update('kmText', t)}
          error={errors.kmText}
          keyboardType="number-pad"
          placeholder="Es. 193000"
          hint={`${kmHint}${lastKmHint}`}
        />
        {allowedFuels.length > 1 ? (
          <ChoiceField<FuelKind>
            label="Carburante"
            required
            options={allowedFuels.map((f) => ({ value: f, label: FUEL_KIND_LABELS[f] }))}
            value={draft.fuel}
            onChange={(v) => {
              setFuelTouched(true);
              update('fuel', v);
            }}
            error={errors.fuel}
          />
        ) : errors.fuel ? (
          <AppText variant="caption" color={palette.danger}>
            {errors.fuel}
          </AppText>
        ) : null}
        <View style={styles.pair}>
          <View style={styles.flex}>
            <TextField
              label="Litri"
              required
              value={draft.litersText}
              onChangeText={(t) => update('litersText', t)}
              error={errors.litersText}
              keyboardType="decimal-pad"
              placeholder="Es. 35,50"
            />
          </View>
          <View style={styles.flex}>
            <TextField
              label="Importo (€)"
              required
              value={draft.totalText}
              onChangeText={(t) => update('totalText', t)}
              error={errors.totalText}
              keyboardType="decimal-pad"
              placeholder="Es. 28,40"
            />
          </View>
        </View>
        <AppText variant="caption">{price ? `Prezzo: ${price}` : 'Il prezzo al litro si calcola da solo.'}</AppText>
      </Card>

      <Card style={{ gap: SPACING.xs }}>
        <CheckRow
          label="Pieno"
          subtitle="Serbatoio riempito fino allo scatto della pistola. I consumi si calcolano da un pieno all'altro."
          checked={draft.isFull}
          onToggle={() => update('isFull', !draft.isFull)}
        />
        <CheckRow
          label="Ho saltato un rifornimento prima di questo"
          subtitle="Se ti sei dimenticato di registrarne uno: il calcolo dei consumi riparte da qui."
          checked={draft.missedPrevious}
          onToggle={() => update('missedPrevious', !draft.missedPrevious)}
        />
      </Card>

      <Card style={{ gap: SPACING.lg }}>
        <View style={{ gap: SPACING.sm }}>
          <TextField
            label="Distributore"
            value={draft.station}
            onChangeText={(t) => {
              setStationFocused(true);
              update('station', t);
            }}
            error={errors.station}
            autoCapitalize="words"
            maxLength={60}
            placeholder="Facoltativo"
          />
          {suggestions.length > 0 ? (
            <View style={styles.suggestions}>
              {suggestions.map((name) => (
                <Pressable
                  key={name}
                  accessibilityRole="button"
                  accessibilityLabel={`Usa il distributore ${name}`}
                  onPress={() => {
                    update('station', name);
                    setStationFocused(false);
                  }}
                  style={[styles.suggestion, { borderColor: palette.border, backgroundColor: palette.surfaceAlt }]}>
                  <AppText variant="caption" color={palette.text}>
                    {name}
                  </AppText>
                </Pressable>
              ))}
            </View>
          ) : null}
        </View>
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
      {props.mode === 'edit' ? (
        <Button label="Elimina rifornimento" icon="delete" variant="danger" onPress={remove} disabled={saving} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  pair: { flexDirection: 'row', gap: SPACING.md },
  flex: { flex: 1 },
  suggestions: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  suggestion: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: RADIUS.pill,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs,
  },
});
