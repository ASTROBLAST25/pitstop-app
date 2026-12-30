/**
 * Modulo del rifornimento, per crearne uno nuovo o modificarlo (SPEC.md §6.2, S10; §7.6).
 *
 * - Data proposta: oggi. Km vuoti e obbligatori (i km del rifornimento contano per i consumi:
 *   meglio leggerli sul contachilometri che riusare quelli attuali); sotto si mostra l'ultimo dato.
 * - Carburante: solo per le auto bifuel (GPL o benzina, proposto il GPL).
 * - Prezzo al litro calcolato mentre si scrive; se è insolito (fuori da 0,30–4,00 €/l) si chiede conferma.
 * - Se il consumo tra due pieni diventa impossibile (fuori da 3-50 km/l) si chiede conferma (P102).
 * - In queste domande è in evidenza «Correggi»: di fretta non si conferma uno sbaglio.
 * - "Pieno" spuntato di serie (SPEC.md §12, P20), sopra Litri e Importo per vederlo scrivendo (P117).
 * - I km vengono controllati rispetto alle altre letture (§7.1).
 * - In modifica c'è anche "Elimina".
 */
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { checkFuelKm, listFuelEntries, listStations, saveFuelEntry } from '@/db/fuel';
import { getCurrentKm } from '@/db/odometer';
import { useDb } from '@/db/provider';
import { nowTimestamp, today } from '@/domain/clock';
import {
  defaultFuel,
  formatLiters,
  formatPricePerLiter,
  FUEL_KIND_LABELS,
  fuelKindsFor,
  isSuspiciousPrice,
  oddConsumption,
  oddConsumptionText,
  parseLitersInput,
  validateFuelDraft,
  type FuelDraft,
  type FuelEntry,
  type FuelField,
  type FuelKind,
} from '@/domain/fuel';
import { formatEuro, formatKm, parseEuroInput, withArticle } from '@/domain/format';
import { CHECK_KM, conflictText, suspiciousKmText } from '@/domain/odometer';
import { filterWorkshopSuggestions } from '@/domain/service';
import type { FuelType } from '@/domain/vehicle';
import { RADIUS, SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

import { confirm, notify, notifyCheckData } from './confirm';
import { DateField } from './date-field';
import { useKmConflict } from './km-conflict';
import { useRevealWhile } from './scroll-to-error';
import { AppText, Card, CheckRow, ChoiceField, SaveButton, TextField } from './ui';
import { allowExit, useUnsavedGuard } from './unsaved';

type Props =
  | { mode: 'create'; vehicleId: string; vehicleFuel: FuelType; onSaved: (id: string) => void }
  | { mode: 'edit'; entry: FuelEntry; vehicleFuel: FuelType; onSaved: (id: string) => void };

/** Sotto il campo dei litri dopo «Correggi», come `CHECK_KM` per i km. */
const CHECK_LITERS = 'Controlla i litri.';

/** 3512 → "35,12"; 2850 → "28,50". */
function decimalText(hundredths: number): string {
  return (hundredths / 100).toFixed(2).replace('.', ',');
}

function initialDraft(props: Props): FuelDraft {
  if (props.mode === 'create') {
    return {
      date: today(),
      kmText: '',
      fuel: defaultFuel(props.vehicleFuel),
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
  const showKmConflict = useKmConflict(vehicleId);

  const [draft, setDraft] = useState<FuelDraft>(() => initialDraft(props));
  const [errors, setErrors] = useState<Partial<Record<FuelField, string>>>({});
  const [saving, setSaving] = useState(false);
  // `saving` cambia solo al prossimo disegno: due tocchi ravvicinati passerebbero entrambi.
  const locked = useRef(false);
  const litersRef = useRef<ComponentRef<typeof TextInput>>(null);
  const totalRef = useRef<ComponentRef<typeof TextInput>>(null);
  const [dirty, setDirty] = useState(false);
  useUnsavedGuard(dirty);
  const [stations, setStations] = useState<string[]>([]);
  const [stationFocused, setStationFocused] = useState(false);
  const [lastKm, setLastKm] = useState<{ km: number; date: string } | null>(null);

  // Carburanti ammessi: quelli del veicolo, più quello già salvato (se il veicolo nel frattempo è cambiato).
  const kinds = fuelKindsFor(props.vehicleFuel);
  const allowedFuels: FuelKind[] =
    props.mode === 'edit' && !kinds.includes(props.entry.fuel) ? [...kinds, props.entry.fuel] : kinds;

  useEffect(() => {
    listStations(db).then(setStations, () => setStations([]));
    getCurrentKm(db, vehicleId).then(setLastKm, () => setLastKm(null));
  }, [db, vehicleId]);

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
    if (locked.current) return;
    const result = validateFuelDraft(draft, { today: today(), allowedFuels });
    if (!result.ok) {
      setErrors(result.errors);
      notifyCheckData(...Object.values(result.errors));
      return;
    }
    // Gli errori di un tentativo di prima non valgono più: quelli ancora veri tornano qui sotto.
    setErrors({});
    const input = result.value;
    let saved = false;
    locked.current = true;
    setSaving(true);
    try {
      const check = await checkFuelKm(db, vehicleId, { date: input.date, km: input.km }, entryId, today());
      if (!check.ok) {
        setErrors({ kmText: conflictText(check) });
        void showKmConflict(check);
        return;
      }
      if (check.suspicious) {
        const proceed = await confirm(
          'Sei sicuro dei km?',
          suspiciousKmText(input.km, check.suspicious),
          { confirmLabel: 'Sì, sono giusti', cancelLabel: 'Correggi', tone: 'warning', preferCancel: true },
        );
        if (!proceed) {
          setErrors({ kmText: CHECK_KM });
          return;
        }
      }
      if (isSuspiciousPrice(input.totalCents, input.litersCl)) {
        const proceed = await confirm(
          'Sei sicuro di litri e importo?',
          `Hai scritto ${formatLiters(input.litersCl)} e ${formatEuro(input.totalCents)}: il prezzo risulta ${formatPricePerLiter(input.totalCents, input.litersCl)}, un valore insolito. Controlla di non aver scambiato i litri con l'importo o scritto una cifra in più.`,
          { confirmLabel: 'Sì, sono giusti', cancelLabel: 'Correggi', tone: 'warning', preferCancel: true },
        );
        if (!proceed) {
          setErrors({ litersText: CHECK_LITERS, totalText: "Controlla l'importo." });
          return;
        }
      }
      const odd = oddConsumption(
        await listFuelEntries(db, vehicleId),
        // Uno nuovo va dopo quelli dello stesso giorno e con gli stessi km, come una volta salvato.
        { ...input, id: entryId ?? '', createdAt: props.mode === 'edit' ? props.entry.createdAt : nowTimestamp() },
        props.vehicleFuel,
      );
      if (odd) {
        const proceed = await confirm('Sei sicuro di km e litri?', oddConsumptionText(odd), {
          confirmLabel: 'Sì, sono giusti',
          cancelLabel: 'Correggi',
          tone: 'warning',
          preferCancel: true,
        });
        if (!proceed) {
          setErrors({ kmText: CHECK_KM, litersText: CHECK_LITERS });
          return;
        }
      }
      const id = await saveFuelEntry(db, { id: entryId, vehicleId, input, kmConfirmed: check.suspicious !== null });
      saved = true;
      allowExit();
      setDirty(false);
      props.onSaved(id);
    } catch (error) {
      notify('Salvataggio non riuscito', errorMessage(error));
    } finally {
      // Salvato: «Salva» resta spento finché la pagina non si chiude, o un altro tocco salverebbe un doppione.
      if (!saved) {
        locked.current = false;
        setSaving(false);
      }
    }
  };

  const isPastDate = draft.date !== null && draft.date !== today();
  const kmHint = isPastDate
    ? `Scrivi i km che segnava il contachilometri ${withArticle('il', draft.date as string)}.`
    : 'Leggili sul contachilometri: servono per calcolare i consumi.';
  const lastKmHint =
    props.mode === 'create' && lastKm ? ` Ultimo dato: ${formatKm(lastKm.km)} ${withArticle('il', lastKm.date)}.` : '';
  const suggestions = stationFocused ? filterWorkshopSuggestions(stations, draft.station) : [];
  const stationRef = useRevealWhile(suggestions.length > 0);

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
          onNext={() => litersRef.current?.focus()}
          placeholder="Es. 193000"
          hint={`${kmHint}${lastKmHint}`}
        />
        {allowedFuels.length > 1 ? (
          <ChoiceField<FuelKind>
            label="Carburante"
            required
            options={allowedFuels.map((f) => ({ value: f, label: FUEL_KIND_LABELS[f] }))}
            value={draft.fuel}
            onChange={(v) => update('fuel', v)}
            error={errors.fuel}
          />
        ) : errors.fuel ? (
          <AppText variant="caption" color={palette.danger}>
            {errors.fuel}
          </AppText>
        ) : null}
        {/* Sopra Litri e Importo: scrivendoli, con la tastiera aperta, resta in vista (P117). */}
        <CheckRow
          label="Pieno"
          subtitle="Serbatoio riempito fino allo scatto della pistola. I consumi si calcolano da un pieno all'altro."
          checked={draft.isFull}
          onToggle={() => update('isFull', !draft.isFull)}
        />
        <View style={styles.pair}>
          <View style={styles.flex}>
            <TextField
              label="Litri"
              inputRef={litersRef}
              onNext={() => totalRef.current?.focus()}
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
              inputRef={totalRef}
              required
              value={draft.totalText}
              onChangeText={(t) => update('totalText', t)}
              error={errors.totalText}
              keyboardType="decimal-pad"
              placeholder={draft.fuel === 'gpl' ? 'Es. 28,40' : 'Es. 62,00'}
            />
          </View>
        </View>
        <AppText variant="caption">{price ? `Prezzo: ${price}` : 'Il prezzo al litro si calcola da solo.'}</AppText>
      </Card>

      <Card style={{ gap: SPACING.xs }}>
        <CheckRow
          label="Ho saltato un rifornimento prima di questo"
          subtitle="Se ti sei dimenticato di registrarne uno: il calcolo dei consumi riparte da qui."
          checked={draft.missedPrevious}
          onToggle={() => update('missedPrevious', !draft.missedPrevious)}
        />
      </Card>

      <Card style={{ gap: SPACING.lg }}>
        <View ref={stationRef} collapsable={false} style={{ gap: SPACING.sm }}>
          <TextField
            label="Distributore"
            value={draft.station}
            onChangeText={(t) => {
              setStationFocused(true);
              update('station', t);
            }}
            // I suggerimenti compaiono appena si entra nella casella.
            onFocus={() => setStationFocused(true)}
            onBlur={() => setStationFocused(false)}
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

      <SaveButton label={saving ? 'Salvataggio…' : 'Salva'} onPress={save} disabled={saving} />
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
    // Alti abbastanza da toccarli con il dito.
    minHeight: 44,
    justifyContent: 'center',
  },
});
