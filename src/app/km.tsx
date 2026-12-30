/**
 * Aggiorna km (SPEC.md §6.2, S8; §7.1): nuova lettura del contachilometri con i controlli
 * di coerenza, e le ultime 3 letture con «Vedi tutto lo storico» (Storico dei km, 20/12/2026).
 * Solo le letture inserite qui si possono eliminare: le altre appartengono a un intervento
 * (o al veicolo, quella iniziale).
 */
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { View } from 'react-native';

import { confirm, notify, toast } from '@/components/confirm';
import { useKmConflict } from '@/components/km-conflict';
import { DateField } from '@/components/date-field';
import { ReadingRow, removeReading } from '@/components/readings';
import { AppText, Button, Card, Screen, TextField } from '@/components/ui';
import { addManualReading, checkNewReading, listReadings, type StoredReading } from '@/db/odometer';
import { useDb } from '@/db/provider';
import { today, type IsoDate } from '@/domain/clock';
import { formatKm, parseIntegerInput, withArticle } from '@/domain/format';
import { CHECK_KM, conflictText, sortReadings, suspiciousKmText } from '@/domain/odometer';
import { readingsToCheck } from '@/domain/odometer-history';
import { describeRate, kmContextFrom } from '@/domain/schedule';
import { MAX_KM } from '@/domain/vehicle';
import { useAppState } from '@/state/app-state';
import { SPACING } from '@/theme/colors';
import { allowExit, useUnsavedGuard } from '@/components/unsaved';

export default function UpdateKmScreen() {
  const db = useDb();
  const { selectedVehicle, refresh, dataVersion } = useAppState();
  const [readings, setReadings] = useState<StoredReading[]>([]);
  const [date, setDate] = useState<IsoDate | null>(() => today());
  const [kmText, setKmText] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [saving, setSaving] = useState(false);
  // `saving` cambia solo al prossimo disegno: due tocchi ravvicinati passerebbero entrambi.
  const locked = useRef(false);
  // "Uscire senza salvare?" se l'utente ha scritto qualcosa (v1.1).
  const [dirty, setDirty] = useState(false);
  useUnsavedGuard(dirty);

  const vehicleId = selectedVehicle?.id ?? null;
  const showKmConflict = useKmConflict(vehicleId);
  useFocusEffect(
    useCallback(() => {
      let active = true;
      if (vehicleId) {
        listReadings(db, vehicleId).then((list) => {
          if (active) setReadings(list);
        });
      }
      return () => {
        active = false;
      };
      // dataVersion: ricarica dopo ogni modifica ai dati
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [db, vehicleId, dataVersion]),
  );

  if (!selectedVehicle) {
    return (
      <Screen>
        <AppText>Nessuna auto attiva: aggiungine una dalla Home.</AppText>
      </Screen>
    );
  }

  const km = kmContextFrom(readings);
  const recent = sortReadings(readings).reverse().slice(0, 3);
  const toCheck = readingsToCheck(readings);

  const save = async () => {
    if (locked.current) return;
    const value = parseIntegerInput(kmText);
    if (!date) {
      notify('Manca la data', 'Scegli la data della lettura.', 'warning');
      return;
    }
    if (!kmText.trim()) {
      setError('Inserisci i km del contachilometri.');
      return;
    }
    if (value === null || value > MAX_KM) {
      setError('Km non validi: scrivi solo numeri, es. 193500.');
      return;
    }
    let written = false;
    locked.current = true;
    setSaving(true);
    try {
      const check = await checkNewReading(db, selectedVehicle.id, { date, km: value }, today());
      if (!check.ok) {
        setError(conflictText(check));
        void showKmConflict(check);
        return;
      }
      if (check.suspicious) {
        const proceed = await confirm(
          'Sei sicuro dei km?',
          suspiciousKmText(value, check.suspicious),
          { confirmLabel: 'Sì, sono giusti', cancelLabel: 'Correggi', tone: 'warning', preferCancel: true },
        );
        if (!proceed) {
          setError(CHECK_KM);
          return;
        }
      }
      await addManualReading(db, selectedVehicle.id, { date, km: value, confirmed: check.suspicious !== null });
      written = true;
      await refresh();
      allowExit();
      router.back();
      toast('Km aggiornati');
    } catch (e) {
      notify('Salvataggio non riuscito', e instanceof Error ? e.message : String(e));
    } finally {
      // Scritto: resta spento finché la pagina non si chiude, o un altro tocco farebbe un doppione.
      if (!written) {
        locked.current = false;
        setSaving(false);
      }
    }
  };

  const remove = (reading: StoredReading) => removeReading(db, reading, refresh);

  return (
    <Screen>
      <AppText>
        {km.kmNow !== null ? `Km attuali di ${selectedVehicle.name}: ${formatKm(km.kmNow)}.` : `Nessuna lettura per ${selectedVehicle.name}.`}
      </AppText>
      <Card style={{ gap: SPACING.lg }}>
        <DateField label="Data" required clearable={false} value={date} onChange={setDate} maximumDate={today()} />
        <TextField
          label="Km sul contachilometri"
          required
          value={kmText}
          onChangeText={(t) => {
            setDirty(true);
            setKmText(t);
            setError(undefined);
          }}
          error={error}
          keyboardType="number-pad"
          placeholder={km.kmNow !== null ? `Es. ${km.kmNow + 500}` : 'Es. 193000'}
          hint={date && date !== today() ? `I km che segnava il contachilometri ${withArticle('il', date)}.` : undefined}
        />
        <Button label={saving ? 'Salvataggio…' : 'Salva'} icon="check" onPress={save} disabled={saving} />
      </Card>

      <AppText variant="caption">{describeRate(km.rate)}</AppText>

      <View>
        <AppText variant="subtitle">Ultime letture</AppText>
        {recent.map((r) => (
          <ReadingRow key={r.id} reading={r} toCheck={toCheck.get(r.id)} onRemove={remove} />
        ))}
      </View>
      {readings.length > 0 ? (
        <Button label="Vedi tutto lo storico" icon="history" variant="secondary" onPress={() => router.push('/storico-km')} />
      ) : null}
    </Screen>
  );
}
