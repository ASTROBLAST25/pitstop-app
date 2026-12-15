/**
 * "È disponibile PitStop 1.x" (v1.2, SPEC.md P59): si apre da sola all'apertura dell'app vera
 * quando su GitHub c'è una versione più nuova, oppure da "Cerca aggiornamenti" (Informazioni).
 * "Aggiorna" scarica il file (con l'avanzamento) e apre l'installazione di Android, che chiede
 * sempre la conferma. "Non ora" la ripropone dopo 7 giorni.
 * v1.4 (P64): prima propone «Fai un backup e aggiorna» (Drive se collegato, se no il telefono);
 * se l'ultimo backup è di meno di 24 ore fa resta solo «Aggiorna».
 */
import { router, Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { describeBackupMoment, isBackupRecent } from '@/backup/auto';
import { errorMessage } from '@/backup/restore-ui';
import { backupBeforeUpdate, lastBackupAt, updateBackupTarget, useBackupActivity } from '@/backup/service';
import { toast } from '@/components/confirm';
import { AppText, Button, Card, Icon, Screen } from '@/components/ui';
import { useDb } from '@/db/provider';
import { formatMegabytes, shortVersion } from '@/domain/update';
import { downloadAndInstall, getOfferedRelease, openInstaller, snoozeUpdate } from '@/state/update-check';
import { currentAppVersion } from '@/state/whats-new';
import { RADIUS, SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

type Phase =
  | { kind: 'pronta' }
  | { kind: 'backup' }
  | { kind: 'scarico'; share: number | null }
  | { kind: 'installa' }
  | { kind: 'errore'; message: string }
  | { kind: 'errore_backup'; message: string };

export default function UpdateScreen() {
  const db = useDb();
  const palette = usePalette();
  const release = getOfferedRelease();
  const [phase, setPhase] = useState<Phase>({ kind: 'pronta' });
  // Ultimo backup (undefined finché non è letto) e dove andrebbe quello nuovo.
  const [lastAt, setLastAt] = useState<string | null | undefined>(undefined);
  const [target, setTarget] = useState<'drive' | 'telefono'>('telefono');
  // Un backup automatico su Drive può essere in corso (parte anche lui all'apertura dell'app).
  const activity = useBackupActivity();

  useEffect(() => {
    lastBackupAt(db).then(setLastAt, () => setLastAt(null));
    updateBackupTarget(db).then(setTarget, () => undefined);
  }, [db]);

  if (!release) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Aggiornamento' }} />
        <AppText>Nessun aggiornamento da installare.</AppText>
      </Screen>
    );
  }
  const version = shortVersion(release.version);

  const update = async () => {
    setPhase({ kind: 'scarico', share: 0 });
    try {
      await downloadAndInstall(db, release, (share) => setPhase({ kind: 'scarico', share }));
      setPhase({ kind: 'installa' });
    } catch (e) {
      setPhase({ kind: 'errore', message: e instanceof Error ? e.message : String(e) });
    }
  };

  const backupAndUpdate = async () => {
    setPhase({ kind: 'backup' });
    try {
      const done = await backupBeforeUpdate(db);
      if (!done) {
        setPhase({
          kind: 'errore_backup',
          message: 'Backup non fatto: non hai scelto la cartella. Riprova, oppure aggiorna senza backup.',
        });
        return;
      }
      setLastAt(new Date().toISOString());
      toast(done.where === 'drive' ? 'Backup fatto su Google Drive' : `Backup salvato in ${done.folder}`);
    } catch (e) {
      setPhase({ kind: 'errore_backup', message: `Backup non riuscito. ${errorMessage(e)}` });
      return;
    }
    await update();
  };

  const install = async () => {
    try {
      await openInstaller();
    } catch (e) {
      setPhase({ kind: 'errore', message: e instanceof Error ? e.message : String(e) });
    }
  };

  const later = async () => {
    await snoozeUpdate(db, release).catch(() => undefined);
    router.back();
  };

  const downloading = phase.kind === 'scarico';
  const backingUp = phase.kind === 'backup';
  const busy = downloading || backingUp || activity !== null;
  const percent = downloading && phase.share !== null ? Math.round(phase.share * 100) : null;
  // Il backup si propone solo se l'ultimo non è di meno di 24 ore fa (orologio vero del telefono).
  const recent = isBackupRecent(lastAt ?? null, new Date());
  const offerBackup = lastAt !== undefined && !recent;
  const whereText = target === 'drive' ? 'su Google Drive' : 'nella cartella dei backup del telefono';
  const lastText = lastAt ? `Ultimo backup: ${describeBackupMoment(lastAt, new Date())}.` : 'Non hai ancora fatto nessun backup.';

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Aggiornamento' }} />
      <Card style={styles.card}>
        <View style={[styles.bubble, { backgroundColor: palette.surfaceAlt }]}>
          <Icon name="system_update" size={32} color={palette.primary} />
        </View>
        <AppText variant="title">{`È disponibile PitStop ${version}`}</AppText>
        <AppText color={palette.textSecondary}>
          {`Hai la versione ${shortVersion(currentAppVersion())}.${release.apkBytes > 0 ? ` Il file pesa ${formatMegabytes(release.apkBytes)}: meglio con il Wi-Fi.` : ''}`}
        </AppText>
        {release.notes.length > 0 ? (
          <View style={styles.notes}>
            <AppText variant="label">Novità</AppText>
            {release.notes.map((note) => (
              <View key={note} style={styles.bullet}>
                <AppText color={palette.textSecondary}>•</AppText>
                <AppText style={styles.flex}>{note}</AppText>
              </View>
            ))}
          </View>
        ) : null}
      </Card>

      {lastAt !== undefined && phase.kind !== 'installa' ? (
        <Card style={styles.card}>
          <View style={styles.row}>
            <Icon name={recent ? 'check_circle' : 'backup'} size={22} color={recent ? palette.success : palette.primary} />
            <AppText style={styles.flex}>{lastText}</AppText>
          </View>
          {offerBackup ? (
            <AppText variant="caption">{`Prima di aggiornare ti consiglio un backup: lo salvo ${whereText}.`}</AppText>
          ) : null}
        </Card>
      ) : null}

      {backingUp ? (
        <Card style={styles.card}>
          <AppText>{`Faccio il backup ${whereText}…`}</AppText>
        </Card>
      ) : !downloading && activity !== null ? (
        <Card style={styles.card}>
          <AppText>Backup in corso: aspetta che finisca.</AppText>
        </Card>
      ) : null}

      {downloading ? (
        <Card style={styles.card}>
          <AppText>{percent !== null ? `Scarico la versione ${version}… ${percent}%` : `Scarico la versione ${version}…`}</AppText>
          <View style={[styles.track, { backgroundColor: palette.surfaceAlt }]}>
            <View style={[styles.fill, { backgroundColor: palette.primary, width: `${percent ?? 5}%` }]} />
          </View>
        </Card>
      ) : null}

      {phase.kind === 'installa' ? (
        <Card style={styles.card}>
          <AppText>
            Android ti chiede di confermare l&apos;installazione. La prima volta può chiederti di consentire a PitStop di
            installare app: tocca «Impostazioni», attiva il permesso e torna qui.
          </AppText>
          <AppText variant="caption">I tuoi dati restano: l&apos;aggiornamento si installa sopra la versione di adesso.</AppText>
          <Button label="Apri di nuovo l'installazione" icon="install_mobile" onPress={install} />
        </Card>
      ) : null}

      {phase.kind === 'errore' || phase.kind === 'errore_backup' ? (
        <Card style={styles.card}>
          <AppText color={palette.danger}>{phase.message}</AppText>
        </Card>
      ) : null}

      {phase.kind !== 'installa' && offerBackup ? (
        <>
          <Button
            label={phase.kind === 'errore_backup' ? 'Riprova il backup e aggiorna' : 'Fai un backup e aggiorna'}
            icon="backup"
            onPress={backupAndUpdate}
            disabled={busy}
          />
          <Button label="Aggiorna senza backup" icon="download" variant="secondary" onPress={update} disabled={busy} />
        </>
      ) : null}
      {phase.kind !== 'installa' && !offerBackup ? (
        <Button
          label={phase.kind === 'errore' ? 'Riprova' : 'Aggiorna'}
          icon="download"
          onPress={update}
          disabled={busy || lastAt === undefined}
        />
      ) : null}
      <Button label="Non ora" variant="ghost" onPress={later} disabled={busy} />
      <AppText variant="caption" style={styles.center}>
        «Non ora»: te lo richiedo tra 7 giorni. Puoi aggiornare quando vuoi da Impostazioni → Informazioni.
      </AppText>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { gap: SPACING.md },
  bubble: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
  notes: { gap: SPACING.xs },
  bullet: { flexDirection: 'row', gap: SPACING.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  flex: { flex: 1 },
  track: { height: 8, borderRadius: RADIUS.pill, overflow: 'hidden' },
  fill: { height: 8, borderRadius: RADIUS.pill },
  center: { textAlign: 'center' },
});
