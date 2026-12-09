/**
 * Aggiorna km (SPEC.md §6.2, S8; §7.1): nuova lettura del contachilometri con i controlli
 * di coerenza, e le ultime letture. Solo le letture inserite qui si possono eliminare:
 * le altre appartengono a un intervento (o al veicolo, quella iniziale).
 */
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';

import { confirm, notify } from '@/components/confirm';
import { DateField } from '@/components/date-field';
import { AppText, Button, Card, ListRow, Screen, TextField, type IconName } from '@/components/ui';
import { addManualReading, checkNewReading, deleteManualReading, listReadings, type StoredReading } from '@/db/odometer';
import { useDb } from '@/db/provider';
import { today, type IsoDate } from '@/domain/clock';
import { formatDate, formatKm, groupThousands, parseIntegerInput } from '@/domain/format';
import { sortReadings, type ReadingSource } from '@/domain/odometer';
import { describeRate, kmContextFrom } from '@/domain/schedule';
import { MAX_KM } from '@/domain/vehicle';
import { useAppState } from '@/state/app-state';
import { SPACING } from '@/theme/colors';
import { allowExit, useUnsavedGuard } from '@/components/unsaved';

const SOURCE_LABELS: Record<ReadingSource, string> = {
  iniziale: 'Km iniziali del veicolo',
  manuale: 'Aggiornamento manuale',
  intervento: 'Da un intervento',
  rifornimento: 'Da un rifornimento',
};

const SOURCE_ICONS: Record<ReadingSource, IconName> = {
  iniziale: 'flag',
  manuale: 'speed',
  intervento: 'build',
  rifornimento: 'local_gas_station',
};

export default function UpdateKmScreen() {
  const db = useDb();
  const { selectedVehicle, refresh, dataVersion } = useAppState();
  const [readings, setReadings] = useState<StoredReading[]>([]);
  const [date, setDate] = useState<IsoDate | null>(() => today());
  const [kmText, setKmText] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [saving, setSaving] = useState(false);
  // "Uscire senza salvare?" se l'utente ha scritto qualcosa (v1.1).
  const [dirty, setDirty] = useState(false);
  useUnsavedGuard(dirty);

  const vehicleId = selectedVehicle?.id ?? null;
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
        <AppText>Nessun veicolo attivo: aggiungine uno dalla Home.</AppText>
      </Screen>
    );
  }

  const km = kmContextFrom(readings);
  const recent = sortReadings(readings).reverse().slice(0, 15);

  const save = async () => {
    if (saving) return;
    const value = parseIntegerInput(kmText);
    if (!date) {
      notify('Manca la data', 'Scegli la data della lettura.', 'warning');
      return;
    }
    if (value === null || value > MAX_KM) {
      setError('Km non validi: scrivi solo numeri, es. 193500.');
      return;
    }
    setSaving(true);
    try {
      const check = await checkNewReading(db, selectedVehicle.id, { date, km: value }, today());
      if (!check.ok) {
        setError(check.message);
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
      await addManualReading(db, selectedVehicle.id, { date, km: value });
      await refresh();
      allowExit();
      router.back();
    } catch (e) {
      notify('Salvataggio non riuscito', e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  const remove = async (reading: StoredReading) => {
    const ok = await confirm(
      'Eliminare la lettura?',
      `La lettura del ${formatDate(reading.date)} (${formatKm(reading.km)}) verrà eliminata.`,
      { confirmLabel: 'Elimina', destructive: true },
    );
    if (!ok) return;
    try {
      await deleteManualReading(db, reading.id);
      await refresh();
    } catch (e) {
      notify('Eliminazione non riuscita', e instanceof Error ? e.message : String(e));
    }
  };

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
          hint={date && date !== today() ? `I km che segnava il contachilometri il ${formatDate(date)}.` : undefined}
        />
        <Button label={saving ? 'Salvataggio…' : 'Salva'} icon="check" onPress={save} disabled={saving} />
      </Card>

      <AppText variant="caption">{describeRate(km.rate)}</AppText>

      <View>
        <AppText variant="subtitle">Ultime letture</AppText>
        {recent.map((r) => (
          <ListRow
            key={r.id}
            icon={SOURCE_ICONS[r.source]}
            title={`${formatKm(r.km)} · ${formatDate(r.date)}`}
            subtitle={r.source === 'manuale' ? `${SOURCE_LABELS.manuale} · tocca per eliminarla` : SOURCE_LABELS[r.source]}
            onPress={r.source === 'manuale' ? () => remove(r) : undefined}
          />
        ))}
      </View>
    </Screen>
  );
}
