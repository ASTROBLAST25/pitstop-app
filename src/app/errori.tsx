/**
 * "Errori registrati" (v1.4, SPEC.md P65), da Impostazioni → Informazioni.
 * Gli ultimi 20 errori dell'app, dal più recente: quando, versione, schermata e messaggio.
 * "Cancella" li toglie tutti, dopo una conferma. Si possono allegare al Feedback.
 */
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { confirm, toast } from '@/components/confirm';
import { AppText, Button, Card, Icon, Screen } from '@/components/ui';
import { errorHeadline, type ErrorEntry } from '@/domain/error-log';
import { clearErrors, readErrors } from '@/storage/error-log';
import { SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

export default function ErrorsScreen() {
  const palette = usePalette();
  const [entries, setEntries] = useState<ErrorEntry[]>([]);

  useFocusEffect(useCallback(() => setEntries(readErrors()), []));

  const clear = async () => {
    const ok = await confirm('Cancellare gli errori?', entries.length === 1 ? 'Si toglie l\'errore registrato.' : `Si tolgono tutti i ${entries.length} errori registrati.`, {
      confirmLabel: 'Cancella',
      destructive: true,
    });
    if (!ok) return;
    clearErrors();
    setEntries([]);
    toast('Errori cancellati');
  };

  if (entries.length === 0) {
    return (
      <Screen>
        <Card style={styles.empty}>
          <Icon name="check_circle" size={32} color={palette.success} />
          <AppText>Nessun errore registrato.</AppText>
          <AppText variant="caption" style={styles.center}>
            Se PitStop va in errore, qui trovi cosa è successo. Puoi allegarlo a un feedback.
          </AppText>
        </Card>
      </Screen>
    );
  }

  return (
    <Screen>
      <AppText color={palette.textSecondary}>
        Cosa è successo quando PitStop è andato in errore, dal più recente. Non ci sono dati delle tue auto, ma
        un messaggio può contenere un nome che hai scritto tu. Non parte niente da solo: puoi allegarli a un feedback.
      </AppText>
      {entries.map((e) => (
        <Card key={`${e.at}-${e.message}`} style={styles.card}>
          <AppText variant="caption">{`${errorHeadline(e)}${e.fatal ? ' · app chiusa' : ''}`}</AppText>
          <View style={styles.row}>
            <Icon name="warning" size={20} color={palette.danger} />
            <AppText style={styles.flex}>{`${e.name}: ${e.message}`}</AppText>
          </View>
        </Card>
      ))}
      <Button label="Cancella" icon="delete" variant="secondary" onPress={clear} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  empty: { alignItems: 'center', gap: SPACING.sm },
  center: { textAlign: 'center' },
  card: { gap: SPACING.xs },
  row: { flexDirection: 'row', gap: SPACING.sm, alignItems: 'flex-start' },
  flex: { flex: 1 },
});
