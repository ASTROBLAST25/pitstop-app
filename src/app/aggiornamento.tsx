/**
 * "È disponibile PitStop 1.x" (v1.2, SPEC.md P59): si apre da sola all'apertura dell'app vera
 * quando su GitHub c'è una versione più nuova, oppure da "Cerca aggiornamenti" (Informazioni).
 * "Aggiorna" scarica il file (con l'avanzamento) e apre l'installazione di Android, che chiede
 * sempre la conferma. "Non ora" la ripropone dopo 7 giorni.
 */
import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText, Button, Card, Icon, Screen } from '@/components/ui';
import { useDb } from '@/db/provider';
import { formatMegabytes, shortVersion } from '@/domain/update';
import { downloadAndInstall, getOfferedRelease, openInstaller, snoozeUpdate } from '@/state/update-check';
import { currentAppVersion } from '@/state/whats-new';
import { RADIUS, SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

type Phase = { kind: 'pronta' } | { kind: 'scarico'; share: number | null } | { kind: 'installa' } | { kind: 'errore'; message: string };

export default function UpdateScreen() {
  const db = useDb();
  const palette = usePalette();
  const release = getOfferedRelease();
  const [phase, setPhase] = useState<Phase>({ kind: 'pronta' });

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
      await downloadAndInstall(release, (share) => setPhase({ kind: 'scarico', share }));
      setPhase({ kind: 'installa' });
    } catch (e) {
      setPhase({ kind: 'errore', message: e instanceof Error ? e.message : String(e) });
    }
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
  const percent = downloading && phase.share !== null ? Math.round(phase.share * 100) : null;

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

      {phase.kind === 'errore' ? (
        <Card style={styles.card}>
          <AppText color={palette.danger}>{phase.message}</AppText>
        </Card>
      ) : null}

      {phase.kind !== 'installa' ? (
        <Button
          label={phase.kind === 'errore' ? 'Riprova' : 'Aggiorna'}
          icon="download"
          onPress={update}
          disabled={downloading}
        />
      ) : null}
      <Button label="Non ora" variant="ghost" onPress={later} disabled={downloading} />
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
  flex: { flex: 1 },
  track: { height: 8, borderRadius: RADIUS.pill, overflow: 'hidden' },
  fill: { height: 8, borderRadius: RADIUS.pill },
  center: { textAlign: 'center' },
});
