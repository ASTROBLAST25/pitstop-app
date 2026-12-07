/**
 * Strumenti sviluppatore (SPEC.md §10.3) — solo nella versione di prova (__DEV__).
 * - Data simulata: fa credere all'app che oggi sia un altro giorno (resta finché l'app non si riavvia).
 * - Notifica di prova tra 2 o 5 minuti (prova M-05: arriva ad app chiusa e dopo il riavvio?).
 * - Ripeti primo avvio.
 * - Cancella tutti i dati.
 */
import { useEffect, useState } from 'react';
import { Linking, View } from 'react-native';

import { confirm, notify } from '@/components/confirm';
import { DateField } from '@/components/date-field';
import { AppText, Button, Card, Screen } from '@/components/ui';
import { useDb } from '@/db/provider';
import { deleteSetting, SETTING_KEYS } from '@/db/settings';
import { deleteAllData } from '@/db/vehicles';
import { getSimulatedToday, setSimulatedToday, today, type IsoDate } from '@/domain/clock';
import { formatDate } from '@/domain/format';
import { requestReschedule } from '@/notifications/scheduler';
import {
  getPermission,
  listScheduled,
  requestPermission,
  scheduleTestNotification,
  type PermissionState,
  type ScheduledInfo,
} from '@/notifications/system';
import { useAppState } from '@/state/app-state';
import { deleteAllPhotos } from '@/storage/photos';
import { SPACING } from '@/theme/colors';

export default function DeveloperScreen() {
  const db = useDb();
  const { refresh, setOnboardingDone, activeVehicles, selectedVehicle } = useAppState();
  const [simulated, setSimulated] = useState<IsoDate | null>(getSimulatedToday());
  const [permission, setPermission] = useState<PermissionState | null>(null);
  const [testAt, setTestAt] = useState<Date | null>(null);
  const [scheduled, setScheduled] = useState<ScheduledInfo[] | null>(null);

  useEffect(() => {
    if (!__DEV__) return;
    let active = true;
    Promise.all([getPermission(), listScheduled()])
      .then(([p, list]) => {
        if (active) {
          setPermission(p);
          setScheduled(list);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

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

  const askPermission = async () => {
    if (permission === 'negato') {
      await Linking.openSettings();
      return;
    }
    const p = await requestPermission();
    setPermission(p);
    if (p === 'concesso') await rescheduleAndList();
  };

  /** Riprogramma tutto subito e mostra l'elenco aggiornato. */
  const rescheduleAndList = async () => {
    try {
      await requestReschedule(db);
      setScheduled(await listScheduled());
    } catch (error) {
      notify('Non riuscito', error instanceof Error ? error.message : String(error));
    }
  };

  // Per la prova del tocco si usa, se c'è, un veicolo diverso da quello selezionato.
  const tapTestVehicle = activeVehicles.find((v) => v.id !== selectedVehicle?.id) ?? selectedVehicle;

  const testNotification = async (minutes: number, dueForVehicle?: { id: string; name: string }) => {
    try {
      let p = await getPermission();
      if (p !== 'concesso') {
        p = await requestPermission();
        if (p === 'concesso') await requestReschedule(db);
      }
      setPermission(p);
      if (p !== 'concesso') {
        notify('Notifiche non consentite', "Consenti le notifiche a PitStop (dev), poi riprova.");
        return;
      }
      setTestAt(await scheduleTestNotification(minutes, dueForVehicle));
      setScheduled(await listScheduled());
    } catch (error) {
      notify('Non riuscito', error instanceof Error ? error.message : String(error));
    }
  };

  const scheduledLines = (scheduled ?? [])
    .slice(0, 10)
    .map((n) => `${n.date ? `${formatDate(n.date)} 9:00` : 'Prova'} · ${n.title}${n.title.includes('avvisi') ? `\n${n.body}` : ''}`);

  const permissionText: Record<PermissionState, string> = {
    concesso: 'Permesso: concesso.',
    da_chiedere: 'Permesso: non ancora chiesto.',
    negato: 'Permesso: negato. Si può attivare solo dalle impostazioni di Android.',
  };

  const repeatOnboarding = async () => {
    const ok = await confirm('Ripetere il primo avvio?', 'I veicoli esistenti restano. Vedrai di nuovo il benvenuto.');
    if (!ok) return;
    await deleteSetting(db, SETTING_KEYS.notificationIntroShown);
    await setOnboardingDone(false);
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

      <Card style={{ gap: SPACING.md }}>
        <AppText variant="subtitle">Notifiche</AppText>
        <AppText variant="caption">
          {[
            permission ? permissionText[permission] : 'Permesso: controllo in corso…',
            scheduled !== null ? `Notifiche programmate nel telefono: ${scheduled.length}.` : null,
            testAt
              ? `Notifica di prova programmata per le ${String(testAt.getHours()).padStart(2, '0')}:${String(testAt.getMinutes()).padStart(2, '0')}. Ora puoi chiudere l'app.`
              : null,
          ]
            .filter(Boolean)
            .join('\n')}
        </AppText>
        {permission !== null && permission !== 'concesso' ? (
          <Button
            label={permission === 'negato' ? 'Apri le impostazioni di Android' : 'Consenti le notifiche'}
            icon="notifications"
            variant="secondary"
            onPress={askPermission}
          />
        ) : null}
        <Button label="Notifica di prova tra 2 minuti" icon="schedule" variant="secondary" onPress={() => testNotification(2)} />
        <Button
          label="Tra 5 minuti (prova con il riavvio)"
          icon="restart_alt"
          variant="secondary"
          onPress={() => testNotification(5)}
        />
        {tapTestVehicle ? (
          <Button
            label={`Scadenza di prova tra 1 minuto (${tapTestVehicle.name})`}
            icon="touch_app"
            variant="secondary"
            onPress={() => testNotification(1, { id: tapTestVehicle.id, name: tapTestVehicle.name })}
          />
        ) : null}
      </Card>

      <Card style={{ gap: SPACING.md }}>
        <AppText variant="subtitle">Prossime notifiche programmate</AppText>
        <AppText variant="caption">
          {
            "Calcolate con la data VERA del telefono, non con quella simulata. Si riprogrammano da sole dopo ogni modifica e quando torni nell'app."
          }
        </AppText>
        {scheduledLines.length === 0 ? (
          <AppText variant="caption">Nessuna.</AppText>
        ) : (
          scheduledLines.map((line, i) => (
            <AppText key={i} variant="caption">
              {line}
            </AppText>
          ))
        )}
        <Button label="Riprogramma adesso" icon="sync" variant="secondary" onPress={rescheduleAndList} />
      </Card>

      <View style={{ gap: SPACING.sm }}>
        <Button label="Ripeti primo avvio" icon="restart_alt" variant="secondary" onPress={repeatOnboarding} />
        <Button label="Cancella tutti i dati" icon="delete_forever" variant="danger" onPress={wipe} />
      </View>
    </Screen>
  );
}
