/**
 * Cambio gomme (v1.1, SPEC.md §7.4), dentro "Nuova scadenza".
 * - Estive e invernali: due promemoria che si ripetono ogni anno ("entro il" 15 novembre e
 *   15 maggio, modificabili), creati insieme.
 * - 4 stagioni: nessun promemoria, perché non si cambiano.
 */
import { router } from 'expo-router';
import { useRef, useState } from 'react';

import { createDeadlines } from '@/db/deadlines';
import { useDb } from '@/db/provider';
import { today } from '@/domain/clock';
import { validateTyreDraft, type TyreDraft, type TyreField } from '@/domain/deadline';
import { ADMIN_LABELS, nextTyreDue, type TyreType } from '@/domain/schedule';
import { SPACING } from '@/theme/colors';

import { notify, notifyCheckData } from './confirm';
import { DateField } from './date-field';
import { AppText, Button, Card, ChoiceField, SaveButton, TextField } from './ui';
import { allowExit } from './unsaved';

type TyreKind = 'estive_invernali' | 'quattro_stagioni';

const KIND_OPTIONS: { value: TyreKind; label: string }[] = [
  { value: 'estive_invernali', label: 'Estive e invernali' },
  { value: 'quattro_stagioni', label: '4 stagioni' },
];

/** Suggerimento del campo Note per i promemoria delle gomme (anche in Modifica). */
export const TYRE_NOTES_PLACEHOLDER = "Es. gommista, dove sono le gomme dell'altra stagione…";

export const TYRE_DATE_HINTS: Record<TyreType, string> = {
  gomme_invernali:
    "Di solito entro il 15 novembre (si possono montare dal 15 ottobre). Se nella tua zona vale un'altra data, usa quella: si ripete ogni anno.",
  gomme_estive:
    "Di solito entro il 15 maggio (l'obbligo delle invernali finisce il 15 aprile). Se vuoi un'altra data, cambiala: si ripete ogni anno.",
};

export function TyreSection({
  vehicleId,
  missing,
  onSaved,
}: {
  vehicleId: string;
  /** Promemoria del cambio gomme che il veicolo non ha ancora (di solito tutti e due). */
  missing: readonly TyreType[];
  onSaved: (id: string) => void;
}) {
  const db = useDb();
  const [kind, setKind] = useState<TyreKind | null>(null);
  const [draft, setDraft] = useState<TyreDraft>(() => {
    const day = today();
    return { dates: Object.fromEntries(missing.map((type) => [type, nextTyreDue(type, day)])), notes: '' };
  });
  const [errors, setErrors] = useState<Partial<Record<TyreField, string>>>({});
  const [saving, setSaving] = useState(false);
  // `saving` cambia solo al prossimo disegno: due tocchi ravvicinati passerebbero entrambi.
  const locked = useRef(false);

  const save = async () => {
    if (locked.current) return;
    const result = validateTyreDraft(draft, missing);
    if (!result.ok) {
      setErrors(result.errors);
      notifyCheckData(...Object.values(result.errors));
      return;
    }
    let written = false;
    locked.current = true;
    setSaving(true);
    try {
      const ids = await createDeadlines(db, vehicleId, result.value);
      written = true;
      allowExit();
      onSaved(ids[0]);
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
    <>
      <Card style={{ gap: SPACING.lg }}>
        <ChoiceField<TyreKind>
          label="Che gomme usi?"
          required
          options={KIND_OPTIONS}
          value={kind}
          onChange={setKind}
          hint="Le 4 stagioni hanno sul fianco la scritta M+S, spesso con un fiocco di neve."
        />
        {kind === 'quattro_stagioni' ? (
          <AppText>
            Con le gomme 4 stagioni non serve cambiarle: con la scritta M+S valgono anche quando ci sono le gomme
            invernali obbligatorie. Non c&apos;è nessun promemoria da aggiungere.
          </AppText>
        ) : null}
        {kind === 'estive_invernali'
          ? missing.map((type) => (
              <DateField
                key={type}
                label={`${ADMIN_LABELS[type]}: da montare entro il`}
                required
                clearable={false}
                value={draft.dates[type] ?? null}
                onChange={(value) => {
                  setDraft((prev) => ({ ...prev, dates: { ...prev.dates, [type]: value } }));
                  setErrors((prev) => ({ ...prev, [type]: undefined }));
                }}
                error={errors[type]}
                hint={TYRE_DATE_HINTS[type]}
              />
            ))
          : null}
        {kind === 'estive_invernali' ? (
          <AppText variant="caption">
            L&apos;avviso arriva 30 giorni prima. Quando cambi le gomme, apri il promemoria e tocca «Ho montato le
            gomme»: passa all&apos;anno dopo.
          </AppText>
        ) : null}
      </Card>

      {kind === 'estive_invernali' ? (
        <>
          <Card>
            <TextField
              label="Note"
              value={draft.notes}
              onChangeText={(text) => {
                setDraft((prev) => ({ ...prev, notes: text }));
                setErrors((prev) => ({ ...prev, notes: undefined }));
              }}
              error={errors.notes}
              multiline
              maxLength={1000}
              placeholder={TYRE_NOTES_PLACEHOLDER}
            />
          </Card>
          <SaveButton label={saving ? 'Salvataggio…' : 'Salva'} onPress={save} disabled={saving} />
        </>
      ) : null}
      {kind === 'quattro_stagioni' ? (
        <Button label="Ho capito" icon="check" variant="secondary" onPress={() => {
          allowExit();
          router.back();
        }} />
      ) : null}
    </>
  );
}
