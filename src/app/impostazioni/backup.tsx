/**
 * Backup e Google Drive (SPEC.md §9, S15).
 *
 * Si apre dalle Impostazioni e anche dalla schermata di benvenuto ("Ho già un backup"):
 * in quel caso, senza dati, si vedono solo le voci per ripristinare.
 */
import * as DocumentPicker from 'expo-document-picker';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, View } from 'react-native';

import { confirm, notify, toast } from '@/components/confirm';
import { AppText, Button, Card, Icon, ListRow, Screen, SwitchRow } from '@/components/ui';
import { useDb } from '@/db/provider';
import { getSetting, setSetting, SETTING_KEYS } from '@/db/settings';
import { useAppState } from '@/state/app-state';
import { useLock } from '@/security/lock';
import { SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';
import { BACKUP_FREQUENCIES, type BackupFrequency } from '@/backup/auto';
import { driveFolderName } from '@/backup/drive';
import { confirmAndRestore, errorMessage, formatInstant } from '@/backup/restore-ui';
import {
  backupFolderLabel,
  backupToDriveNow,
  connect,
  disconnect,
  loadDriveState,
  prepareFromFile,
  saveBackupToPhone,
  shareBackup,
  useBackupActivity,
  type DriveState,
  type PreparedRestore,
} from '@/backup/service';

export default function BackupScreen() {
  const db = useDb();
  const palette = usePalette();
  const { onboardingDone, refresh } = useAppState();
  const activity = useBackupActivity();
  const [last, setLast] = useState<{ at: string | null; kind: string | null }>({ at: null, kind: null });
  const [drive, setDrive] = useState<DriveState | null>(null);
  const [folder, setFolder] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [choosing, setChoosing] = useState(false);
  // Con l'app bloccata nessuna finestra sopra la schermata di blocco.
  const { locked } = useLock();

  const reload = useCallback(async () => {
    setLast({
      at: await getSetting<string>(db, SETTING_KEYS.lastBackupAt),
      kind: await getSetting<string>(db, SETTING_KEYS.lastBackupKind),
    });
    setFolder(await backupFolderLabel(db));
    setDrive(await loadDriveState(db));
  }, [db]);

  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload]),
  );

  // Anche un backup automatico in corso blocca i pulsanti (una sola operazione alla volta).
  const working = busy !== null || activity !== null;

  async function run(label: string, task: () => Promise<void>) {
    setBusy(label);
    try {
      await task();
    } finally {
      setBusy(null);
      await reload();
    }
  }

  const onSaveToPhone = async (chooseFolder: boolean) => {
    const mustChoose = chooseFolder || folder === null;
    if (mustChoose) {
      const ok = await confirm(
        'Scegli la cartella',
        'Si apre la scelta della cartella di Android. Consiglio: apri «Documents», crea una cartella «PitStop», ' +
          'entraci e tocca «Usa questa cartella», poi «Consenti». Da lì in poi i backup si salvano sempre lì.',
        { confirmLabel: 'Scegli cartella' },
      );
      if (!ok) return;
    }
    await run('Salvo il backup…', async () => {
      try {
        const saved = await saveBackupToPhone(db, mustChoose);
        if (!saved) return;
        notify(
          'Backup salvato',
          `Il file ${saved.fileName} è nella cartella ${saved.folder}: lo trovi con l'app dei file del telefono (Archivio). ` +
            'Se il telefono si rompe o lo perdi, questo backup si perde con lui: tienine una copia anche su Google Drive.',
            'success',
        );
      } catch (error) {
        notify('Backup non riuscito', errorMessage(error));
      }
    });
  };

  const onShare = () =>
    run('Creo il backup…', async () => {
      try {
        await shareBackup(db);
      } catch (error) {
        notify('Backup non riuscito', errorMessage(error));
      }
    });

  const onRestoreFromFile = async () => {
    const picked = await DocumentPicker.getDocumentAsync({
      // Qualsiasi file: a seconda dell'app da cui arriva, uno ZIP può avere tipi diversi. Il controllo lo fa l'app.
      type: '*/*',
      copyToCacheDirectory: true,
      multiple: false,
    });
    if (picked.canceled || picked.assets.length === 0) return;
    const uri = picked.assets[0].uri;
    let prepared: PreparedRestore;
    try {
      prepared = prepareFromFile(uri);
    } catch (error) {
      notify('Backup non valido', errorMessage(error));
      return;
    }
    await run('Ripristino in corso…', async () => {
      const wasOnboarded = onboardingDone;
      const done = await confirmAndRestore(db, prepared, refresh);
      if (done && !wasOnboarded) router.replace('/');
    });
  };

  const onConnect = () =>
    run('Collegamento a Google…', async () => {
      try {
        await connect(db);
      } catch (error) {
        notify('Google Drive', errorMessage(error));
      }
    });

  const onDriveBackup = () =>
    run('Carico il backup su Drive…', async () => {
      try {
        await backupToDriveNow(db);
        toast(`Backup salvato su Google Drive, nella cartella «${driveFolderName()}».`);
      } catch (error) {
        notify('Backup su Drive non riuscito', errorMessage(error));
      }
    });

  const onDisconnect = async () => {
    const ok = await confirm(
      'Scollegare Google Drive?',
      'L\'app non farà più backup su Drive. I backup già salvati su Drive restano dove sono.',
      { confirmLabel: 'Scollega', destructive: true, icon: 'link_off' },
    );
    if (ok) await run('Scollego…', () => disconnect(db));
  };

  const toggleWifiOnly = async (value: boolean) => {
    await setSetting(db, SETTING_KEYS.driveWifiOnly, value);
    await reload();
  };

  const chooseFrequency = async (value: BackupFrequency) => {
    setChoosing(false);
    await setSetting(db, SETTING_KEYS.driveAutoBackup, value);
    await reload();
  };

  const where: Record<string, string> = {
    drive: ' su Google Drive',
    telefono: ' nella memoria del telefono',
    file: ' (file condiviso)',
  };
  const lastText = last.at
    ? `Ultimo backup: ${formatInstant(last.at)}${where[last.kind ?? ''] ?? ''}.`
    : 'Nessun backup fatto finora.';

  return (
    <Screen>
      {onboardingDone ? (
        <Card>
          <View style={styles.title}>
            <Icon name="backup" color={palette.primary} />
            <AppText variant="subtitle" style={styles.flex}>
              Backup su file
            </AppText>
          </View>
          <AppText>{lastText}</AppText>
          <AppText variant="caption">
            Un unico file ZIP con tutti i dati e le foto. Puoi salvarlo nella memoria del telefono oppure inviarlo:
            su Drive, su WhatsApp o per email. Disinstallando l&apos;app i dati sul telefono vengono eliminati: tieni sempre
            un backup.
          </AppText>
          <Button label="Salva sul telefono" icon="save" onPress={() => onSaveToPhone(false)} disabled={working} />
          {folder ? (
            <View style={styles.folderRow}>
              <AppText variant="caption" style={styles.flex}>{`Cartella: ${folder}`}</AppText>
              <Button label="Cambia cartella" icon="folder" variant="ghost" onPress={() => onSaveToPhone(true)} disabled={working} />
            </View>
          ) : null}
          <Button label="Crea backup e condividi" icon="share" variant="secondary" onPress={onShare} disabled={working} />
          <AppText variant="caption">
            Con «Crea backup e condividi» la data dell&apos;ultimo backup non cambia: l&apos;app non può sapere se il file è
            stato salvato davvero.
          </AppText>
        </Card>
      ) : (
        <Card>
          <AppText variant="subtitle">Recupera i tuoi dati</AppText>
          <AppText>
            Scegli un file di backup di PitStop (dalla memoria del telefono o da Google Drive), oppure collega Google
            Drive per vedere i backup salvati dall&apos;app.
          </AppText>
        </Card>
      )}

      <Card>
        <View style={styles.title}>
          <Icon name="restore" color={palette.primary} />
          <AppText variant="subtitle" style={styles.flex}>
            Ripristino
          </AppText>
        </View>
        {/* Al primo avvio non ci sono dati da sostituire. */}
        {onboardingDone ? (
          <AppText variant="caption">
            Il ripristino sostituisce tutti i dati attuali con quelli del backup e non si può annullare. Solo se si
            interrompe o dà errore, tornano da soli i dati di prima.
          </AppText>
        ) : null}
        <Button label="Ripristina da file" icon="folder_open" variant="secondary" onPress={onRestoreFromFile} disabled={working} />
      </Card>

      <Card>
        <View style={styles.title}>
          <Icon name="cloud" color={palette.primary} />
          <AppText variant="subtitle" style={styles.flex}>
            Google Drive
          </AppText>
        </View>
        {drive === null ? null : !drive.configured ? (
          <AppText color={palette.textSecondary}>Non configurato in questa versione dell&apos;app.</AppText>
        ) : drive.email === null ? (
          <>
            <AppText variant="caption">
              Facoltativo. L&apos;app salva i backup nella cartella «{driveFolderName()}» del tuo Drive e vede solo
              i file creati da lei, non il resto del Drive.
            </AppText>
            <Button label="Collega Google Drive" icon="add_link" onPress={onConnect} disabled={working} />
          </>
        ) : (
          <>
            <AppText>{`Account: ${drive.email}`}</AppText>
            <AppText variant="caption">
              {drive.lastDriveBackupAt
                ? `Ultimo backup su Drive: ${formatInstant(drive.lastDriveBackupAt)}.`
                : 'Nessun backup su Drive ancora.'}
            </AppText>
            {drive.lastError ? (
              <AppText color={palette.warning}>{`Ultimo backup automatico non riuscito: ${drive.lastError}`}</AppText>
            ) : null}
            {onboardingDone ? (
              <>
                <Button label="Backup su Drive ora" icon="cloud_upload" onPress={onDriveBackup} disabled={working} />
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setChoosing(true)}
                  android_ripple={{ color: palette.surfaceAlt }}
                  style={styles.frequency}>
                  <View style={styles.title}>
                    <AppText style={styles.flex}>Backup automatico</AppText>
                    <AppText variant="label">{BACKUP_FREQUENCIES.find((f) => f.value === drive.frequency)?.label}</AppText>
                    <Icon name="chevron_right" color={palette.muted} />
                  </View>
                  <AppText variant="caption">
                    {drive.frequency === 'disattivato'
                      ? 'Nessuna copia automatica: usa «Backup su Drive ora».'
                      : 'Solo se i dati sono cambiati, anche ad app chiusa. Si tengono gli ultimi 10.'}
                  </AppText>
                </Pressable>
                <SwitchRow
                  label="Solo con il Wi-Fi"
                  subtitle="Il backup automatico aspetta il Wi-Fi."
                  checked={drive.wifiOnly}
                  onToggle={() => toggleWifiOnly(!drive.wifiOnly)}
                />
              </>
            ) : null}
            <Button
              label="Ripristina da Drive"
              icon="cloud_download"
              variant="secondary"
              onPress={() => router.push('/impostazioni/backup-drive')}
              disabled={working}
            />
            <Button label="Scollega" icon="link_off" variant="ghost" onPress={onDisconnect} disabled={working} />
          </>
        )}
      </Card>

      {working ? (
        <View style={styles.busy}>
          <ActivityIndicator color={palette.primary} />
          <AppText variant="caption">{busy ?? 'Backup automatico su Drive in corso…'}</AppText>
        </View>
      ) : null}

      <Modal visible={choosing && !locked} transparent animationType="fade" onRequestClose={() => setChoosing(false)}>
        <Pressable accessibilityLabel="Chiudi" style={styles.backdrop} onPress={() => setChoosing(false)}>
          <Pressable onPress={() => undefined}>
            <Card>
              <AppText variant="subtitle">Backup automatico</AppText>
              <View>
                {BACKUP_FREQUENCIES.map((f) => (
                  <ListRow
                    key={f.value}
                    title={f.label}
                    selected={drive?.frequency === f.value}
                    trailing={null}
                    onPress={() => chooseFrequency(f.value)}
                  />
                ))}
              </View>
              <Button label="Annulla" variant="ghost" onPress={() => setChoosing(false)} />
            </Card>
          </Pressable>
        </Pressable>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  flex: { flex: 1 },
  frequency: { paddingVertical: SPACING.sm, gap: 2 },
  backdrop: { flex: 1, justifyContent: 'center', padding: SPACING.xl, backgroundColor: 'rgba(0, 0, 0, 0.5)' },
  folderRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  busy: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, justifyContent: 'center' },
});
