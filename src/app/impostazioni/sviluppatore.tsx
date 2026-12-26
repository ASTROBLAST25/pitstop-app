/**
 * Strumenti sviluppatore (SPEC.md §10.3) — solo nella versione di prova (__DEV__).
 * - Data simulata: fa credere all'app che oggi sia un altro giorno (resta finché l'app non si riavvia).
 * - Notifica di prova tra 2 o 5 minuti (prova M-05: arriva ad app chiusa e dopo il riavvio?).
 * - Scadenza, promemoria dei km e avviso del 31/12 tra 1 minuto: per provare cosa si apre toccandoli.
 * - Backup: simula un ripristino interrotto (M-09), un backup vecchio di 31 giorni,
 *   un backup su Drive di 8 giorni fa (per far partire il backup automatico).
 * - Aggiornamento da GitHub: apre la pagina dell'aggiornamento con l'ultima Release (P59).
 * - Lavoro ad app chiusa (v1.5, P75): lo fa partire subito; manda la notifica di una versione finta.
 * - Errore di prova: un errore non gestito, per il registro degli errori (P65).
 * - Ripeti primo avvio.
 * - Cancella tutti i dati.
 */
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { DevSettings, Linking, View } from 'react-native';

import { simulateInterruptedRestore } from '@/backup/device-files';
import { confirm, notify, toast } from '@/components/confirm';
import { DateField } from '@/components/date-field';
import { AppText, Button, Card, Screen } from '@/components/ui';
import { useDb } from '@/db/provider';
import { deleteSetting, setSetting, SETTING_KEYS } from '@/db/settings';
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
import { runBackgroundWorkNow } from '@/background/task';
import { presentUpdateNotification } from '@/notifications/system';
import { useAppState } from '@/state/app-state';
import { fetchLatestRelease, offerRelease } from '@/state/update-check';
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

  const testNotification = async (
    minutes: number,
    dueForVehicle?: { id: string; name: string },
    kind: 'scadenze' | 'km' | 'anno' = 'scadenze',
  ) => {
    try {
      let p = await getPermission();
      if (p !== 'concesso') {
        p = await requestPermission();
        if (p === 'concesso') await requestReschedule(db);
      }
      setPermission(p);
      if (p !== 'concesso') {
        notify('Notifiche non consentite', "Consenti le notifiche a PitStop (dev), poi riprova.", 'warning');
        return;
      }
      setTestAt(await scheduleTestNotification(minutes, dueForVehicle, kind));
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

  const interruptRestore = async () => {
    const ok = await confirm(
      'Simulare un ripristino interrotto?',
      'L\'app salva una copia di sicurezza, cancella i veicoli come un ripristino a metà e si riavvia. ' +
        'Al riavvio deve rimettere tutti i dati com\'erano, con un messaggio.',
      { confirmLabel: 'Simula', destructive: true },
    );
    if (!ok) return;
    try {
      await simulateInterruptedRestore(db);
      DevSettings.reload();
    } catch (error) {
      notify('Operazione non riuscita', error instanceof Error ? error.message : String(error));
    }
  };

  const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();

  const oldBackup = async () => {
    await setSetting(db, SETTING_KEYS.lastBackupAt, daysAgo(31));
    await setSetting(db, SETTING_KEYS.lastBackupKind, 'file');
    await requestReschedule(db);
    await refresh();
    toast('Ultimo backup: 31 giorni fa. In Home compare l\'avviso; il promemoria è tra le notifiche programmate.');
  };

  const oldDriveBackup = async () => {
    await setSetting(db, SETTING_KEYS.lastDriveBackupAt, daysAgo(8));
    await setSetting(db, SETTING_KEYS.driveBackupFingerprint, 'dati-diversi');
    toast('Ultimo backup su Drive: 8 giorni fa. Esci dall\'app e rientra: deve partire il backup automatico.');
  };

  /** Avviso di aggiornamento (P59): apre la pagina con l'ultima Release di GitHub, anche se non è più nuova. */
  const tryUpdatePage = async () => {
    try {
      const latest = await fetchLatestRelease();
      if (!latest) {
        notify('Nessuna Release', 'Su GitHub non c\'è una Release con il file dell\'app.', 'warning');
        return;
      }
      offerRelease(latest);
      router.push('/aggiornamento');
    } catch (error) {
      notify('GitHub non risponde', error instanceof Error ? error.message : String(error));
    }
  };

  /** Lavoro ad app chiusa (P75): lo stesso lavoro, subito (backup su Drive se le regole lo chiedono). */
  const runBackgroundNow = async () => {
    const outcome = await runBackgroundWorkNow();
    if (!outcome.ran) {
      notify('Lavoro non fatto', `Motivo: ${outcome.reason.replace('_', ' ')}.`, 'warning');
      return;
    }
    toast(outcome.backup ? 'Fatto: backup su Drive salvato.' : 'Fatto: il backup su Drive non serviva (o non è riuscito: guarda Backup).');
  };

  /** Notifica di nuova versione (P75) con una versione finta: toccandola si apre la pagina dell'aggiornamento. */
  const fakeUpdateNotification = async () => {
    try {
      await presentUpdateNotification({
        version: '1.9.0',
        apkUrl: 'https://github.com/ASTROBLAST25/pitstop-app/releases/download/v1.9/PitStop-v1.9.apk',
        apkBytes: 0,
        notes: ['Versione finta per provare la notifica: non aggiornare.'],
      });
      toast('Notifica mandata: toccala dalla tendina delle notifiche.');
    } catch (error) {
      notify('Notifica non mandata', error instanceof Error ? error.message : String(error));
    }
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
        {tapTestVehicle ? (
          <Button
            label={`Promemoria km tra 1 minuto (${tapTestVehicle.name})`}
            icon="speed"
            variant="secondary"
            onPress={() => testNotification(1, { id: tapTestVehicle.id, name: tapTestVehicle.name }, 'km')}
          />
        ) : null}
        {selectedVehicle ? (
          <Button
            label={`Avviso del 31/12 tra 1 minuto (${selectedVehicle.name})`}
            icon="calendar_month"
            variant="secondary"
            onPress={() => testNotification(1, { id: selectedVehicle.id, name: selectedVehicle.name }, 'anno')}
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

      <Card style={{ gap: SPACING.md }}>
        <AppText variant="subtitle">Backup</AppText>
        <Button label="Simula interruzione del ripristino" icon="sync_problem" variant="secondary" onPress={interruptRestore} />
        <Button label="Ultimo backup 31 giorni fa" icon="history" variant="secondary" onPress={oldBackup} />
        <Button label="Ultimo backup su Drive 8 giorni fa" icon="cloud_sync" variant="secondary" onPress={oldDriveBackup} />
      </Card>

      <Card style={{ gap: SPACING.md }}>
        <AppText variant="subtitle">Lavoro ad app chiusa</AppText>
        <AppText variant="caption">
          Android lo fa partire da solo circa ogni 12 ore, solo ad app chiusa. Qui lo stesso lavoro parte subito, con
          l&apos;app aperta. Nell&apos;app di prova non controlla GitHub: la notifica si prova con una versione finta.
        </AppText>
        <Button label="Fai partire il lavoro adesso" icon="sync" variant="secondary" onPress={runBackgroundNow} />
        <Button label="Notifica di una versione finta" icon="notifications" variant="secondary" onPress={fakeUpdateNotification} />
      </Card>

      <Card style={{ gap: SPACING.md }}>
        <AppText variant="subtitle">Aggiornamento da GitHub</AppText>
        <AppText variant="caption">
          Nell&apos;app vera il controllo parte da solo una volta al giorno. Qui apre la pagina con l&apos;ultima Release, anche
          se è più vecchia: il file è dell&apos;app vera, quindi non confermare l&apos;installazione.
        </AppText>
        <Button label="Prova la pagina di aggiornamento" icon="system_update" variant="secondary" onPress={tryUpdatePage} />
        <Button
          label="Simula un errore"
          icon="bug_report"
          variant="secondary"
          onPress={() =>
            // Fuori dal tocco, come un errore vero non gestito: finisce nel registro (P65).
            setTimeout(() => {
              throw new Error('Errore di prova dagli strumenti sviluppatore');
            }, 0)
          }
        />
      </Card>

      <View style={{ gap: SPACING.sm }}>
        <Button label="Ripeti primo avvio" icon="restart_alt" variant="secondary" onPress={repeatOnboarding} />
        <Button label="Cancella tutti i dati" icon="delete_forever" variant="danger" onPress={wipe} />
      </View>
    </Screen>
  );
}
