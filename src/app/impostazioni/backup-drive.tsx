/**
 * "Ripristina da Drive" (SPEC.md §9.4): elenco dei backup nella cartella dell'app (data e
 * dimensione). Scelto un backup, l'app lo scarica e segue il ripristino normale (§9.2).
 */
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { driveFolderName } from '@/backup/drive';
import { confirmAndRestore, errorMessage, formatInstant, formatSize } from '@/backup/restore-ui';
import { listDriveBackups, prepareFromDrive, useBackupActivity, type DriveBackup } from '@/backup/service';
import { notify } from '@/components/confirm';
import { AppText, Button, Card, ListRow, Screen } from '@/components/ui';
import { useDb } from '@/db/provider';
import { useAppState } from '@/state/app-state';
import { SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

export default function DriveBackupsScreen() {
  const db = useDb();
  const palette = usePalette();
  const { onboardingDone, refresh } = useAppState();
  const activity = useBackupActivity();
  const [backups, setBackups] = useState<DriveBackup[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setBackups(await listDriveBackups(db));
    } catch (e) {
      setBackups(null);
      setError(errorMessage(e));
    }
  }, [db]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const choose = async (backup: DriveBackup) => {
    setBusy('Scarico il backup…');
    try {
      let prepared;
      try {
        prepared = await prepareFromDrive(backup);
      } catch (e) {
        notify('Backup non utilizzabile', errorMessage(e));
        return;
      }
      setBusy('Ripristino in corso…');
      const wasOnboarded = onboardingDone;
      const done = await confirmAndRestore(db, prepared, refresh);
      if (done) {
        if (wasOnboarded) router.back();
        else router.replace('/');
      }
    } finally {
      setBusy(null);
    }
  };

  const working = busy !== null || activity !== null;

  return (
    <Screen>
      <AppText variant="caption">{`Backup nella cartella «${driveFolderName()}» del tuo Google Drive, dal più recente.`}</AppText>
      {error ? (
        <Card>
          <AppText color={palette.warning}>{error}</AppText>
          <Button label="Riprova" variant="secondary" onPress={load} />
        </Card>
      ) : backups === null ? (
        <ActivityIndicator color={palette.primary} />
      ) : backups.length === 0 ? (
        <Card>
          <AppText>Nessun backup su Drive per ora.</AppText>
        </Card>
      ) : (
        <View>
          {backups.map((b) => (
            <ListRow
              key={b.id}
              icon="cloud_download"
              title={formatInstant(b.createdTime)}
              subtitle={`${b.name} · ${formatSize(b.sizeBytes)}`}
              onPress={working ? undefined : () => choose(b)}
            />
          ))}
        </View>
      )}
      {working ? (
        <View style={styles.busy}>
          <ActivityIndicator color={palette.primary} />
          <AppText variant="caption">{busy ?? 'Backup automatico su Drive in corso…'}</AppText>
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  busy: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, justifyContent: 'center' },
});
