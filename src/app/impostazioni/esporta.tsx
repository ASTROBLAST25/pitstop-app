/**
 * Esporta CSV (SPEC.md §6.1, §9.3): crea lo ZIP con le tabelle per Excel e apre il menu di
 * condivisione. Non è un backup: le foto non ci sono e i CSV non si possono ripristinare.
 */
import { useState } from 'react';
import { View } from 'react-native';

import { notify } from '@/components/confirm';
import { AppText, Button, Card, Screen } from '@/components/ui';
import { useDb } from '@/db/provider';
import { shareCsvExport } from '@/export/csv';
import { SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

const FILES = ['veicoli.csv', 'interventi.csv', 'manutenzioni.csv', 'scadenze.csv', 'rifornimenti.csv'];

export default function ExportScreen() {
  const db = useDb();
  const palette = usePalette();
  const [busy, setBusy] = useState(false);

  const exportNow = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await shareCsvExport(db);
    } catch (error) {
      notify('Esportazione non riuscita', error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <Card style={{ gap: SPACING.md }}>
        <AppText variant="subtitle">Tabelle per Excel</AppText>
        <AppText>
          Crea un file ZIP con i dati di tutti i veicoli, anche quelli archiviati, in cinque tabelle da aprire con Excel:
        </AppText>
        <View style={{ gap: 2 }}>
          {FILES.map((name) => (
            <AppText key={name} color={palette.textSecondary}>{`•  ${name}`}</AppText>
          ))}
        </View>
        <AppText color={palette.textSecondary}>
          Dal menu che si apre scegli, per esempio, Drive o Gmail; poi sul computer apri lo ZIP e fai doppio clic su
          una tabella.
        </AppText>
      </Card>

      <Card style={{ gap: SPACING.sm }}>
        <AppText variant="label">Non è un backup</AppText>
        <AppText color={palette.textSecondary}>
          Le foto non ci sono e questi file non si possono rimettere nell&apos;app. Per salvare tutto usa «Backup e
          ripristino».
        </AppText>
      </Card>

      <Button label={busy ? 'Preparazione…' : 'Esporta e condividi'} icon="share" onPress={exportNow} disabled={busy} />
    </Screen>
  );
}
