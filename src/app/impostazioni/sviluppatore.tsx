/**
 * Strumenti sviluppatore (SPEC.md §10.3) — solo nella versione di prova (__DEV__).
 * - Data simulata: fa credere all'app che oggi sia un altro giorno (resta finché l'app non si riavvia).
 * - Ripeti primo avvio.
 * - Cancella tutti i dati.
 */
import { useState } from 'react';
import { View } from 'react-native';

import { confirm, notify } from '@/components/confirm';
import { DateField } from '@/components/date-field';
import { AppText, Button, Card, Screen } from '@/components/ui';
import { useDb } from '@/db/provider';
import { deleteAllData } from '@/db/vehicles';
import { getSimulatedToday, setSimulatedToday, today, type IsoDate } from '@/domain/clock';
import { formatDate } from '@/domain/format';
import { useAppState } from '@/state/app-state';
import { deleteAllPhotos } from '@/storage/photos';
import { SPACING } from '@/theme/colors';

export default function DeveloperScreen() {
  const db = useDb();
  const { refresh, setOnboardingDone } = useAppState();
  const [simulated, setSimulated] = useState<IsoDate | null>(getSimulatedToday());

  if (!__DEV__) {
    return (
      <Screen>
        <AppText>Non disponibile in questa versione.</AppText>
      </Screen>
    );
  }

  const changeDate = async (value: IsoDate | null) => {
    setSimulatedToday(value);
    setSimulated(value);
    await refresh();
  };

  const repeatOnboarding = async () => {
    const ok = await confirm('Ripetere il primo avvio?', 'I veicoli esistenti restano. Vedrai di nuovo il benvenuto.');
    if (ok) await setOnboardingDone(false);
  };

  const wipe = async () => {
    const ok = await confirm(
      'Cancellare tutti i dati?',
      'Veicoli, interventi, foto, letture dei km e impostazioni verranno cancellati. Non si può annullare.',
      { confirmLabel: 'Cancella tutto', destructive: true },
    );
    if (!ok) return;
    try {
      await deleteAllData(db);
      deleteAllPhotos();
      await refresh();
    } catch (error) {
      notify('Operazione non riuscita', error instanceof Error ? error.message : String(error));
    }
  };

  return (
    <Screen>
      <Card style={{ gap: SPACING.md }}>
        <AppText variant="subtitle">Data simulata</AppText>
        <AppText variant="caption">
          {simulated
            ? `L'app crede che oggi sia il ${formatDate(simulated)}. Si azzera al riavvio dell'app.`
            : `Nessuna: l'app usa la data del telefono (${formatDate(today())}).`}
        </AppText>
        <DateField label="Oggi è il" value={simulated} onChange={changeDate} hint="Tocca «Togli» per tornare alla data vera." />
      </Card>

      <View style={{ gap: SPACING.sm }}>
        <Button label="Ripeti primo avvio" icon="restart_alt" variant="secondary" onPress={repeatOnboarding} />
        <Button label="Cancella tutti i dati" icon="delete_forever" variant="danger" onPress={wipe} />
      </View>
    </Screen>
  );
}
