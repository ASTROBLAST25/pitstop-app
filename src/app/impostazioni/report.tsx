/**
 * Report PDF (v1.1, SPEC.md §9.5): si sceglie il veicolo (anche archiviato) e se aggiungere
 * l'elenco completo dei rifornimenti. "Salva sul telefono" mette il PDF in una cartella scelta
 * dall'utente; "Condividi o stampa" apre il menu di condivisione di Android.
 */
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { confirm, notify } from '@/components/confirm';
import { AppText, Button, Card, CheckRow, ChoiceField, Screen } from '@/components/ui';
import { useDb } from '@/db/provider';
import { reportFolderLabel, saveVehicleReportToPhone, shareVehicleReport } from '@/export/pdf';
import { useAppState } from '@/state/app-state';
import { SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

const CONTENTS = [
  'Dati del veicolo e km attuali',
  'Interventi, dal più recente',
  'Manutenzione programmata',
  'Scadenze e pagamenti',
  'Riepilogo di rifornimenti e consumi',
  'Costi per anno e per gruppo',
];

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

export default function ReportScreen() {
  const db = useDb();
  const palette = usePalette();
  const { vehicles, selectedVehicle } = useAppState();
  const [chosenId, setChosenId] = useState<string | null>(null);
  const [includeFuelList, setIncludeFuelList] = useState(false);
  const [busy, setBusy] = useState(false);
  const [folder, setFolder] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      reportFolderLabel(db).then(setFolder, () => setFolder(null));
    }, [db]),
  );

  const vehicle = vehicles.find((v) => v.id === chosenId) ?? selectedVehicle ?? vehicles[0] ?? null;
  const options = vehicles.map((v) => ({ value: v.id, label: v.archived ? `${v.name} (archiviato)` : v.name }));

  const share = async () => {
    if (busy || !vehicle) return;
    setBusy(true);
    try {
      await shareVehicleReport(db, vehicle.id, { includeFuelList });
    } catch (error) {
      notify('Report non creato', message(error));
    } finally {
      setBusy(false);
    }
  };

  const saveToPhone = async (chooseFolder: boolean) => {
    if (busy || !vehicle) return;
    const mustChoose = chooseFolder || folder === null;
    if (mustChoose) {
      const ok = await confirm(
        'Scegli la cartella',
        'Si apre la scelta della cartella di Android. Consiglio: apri "Documents", entra nella cartella "PitStop" ' +
          '(se non c\'è, creala), tocca "Usa questa cartella", poi "Consenti". Da lì in poi i report si salvano sempre lì.',
        { confirmLabel: 'Scegli cartella' },
      );
      if (!ok) return;
    }
    setBusy(true);
    try {
      const saved = await saveVehicleReportToPhone(db, vehicle.id, { includeFuelList }, mustChoose);
      if (saved) {
        notify(
          'Report salvato',
          `Il file ${saved.fileName} è nella cartella ${saved.folder}: lo trovi con l'app dei file del telefono (Archivio).`,
          'success',
        );
      }
    } catch (error) {
      notify('Report non salvato', message(error));
    } finally {
      setBusy(false);
      setFolder(await reportFolderLabel(db).catch(() => null));
    }
  };

  if (!vehicle) {
    return (
      <Screen>
        <Card>
          <AppText>Aggiungi prima un veicolo: il report riassume la sua storia.</AppText>
        </Card>
      </Screen>
    );
  }

  return (
    <Screen>
      <Card style={{ gap: SPACING.md }}>
        <ChoiceField<string> label="Veicolo" options={options} value={vehicle.id} onChange={setChosenId} />
        <View style={{ gap: 2 }}>
          <AppText variant="label">Nel PDF</AppText>
          {CONTENTS.map((line) => (
            <AppText key={line} color={palette.textSecondary}>{`•  ${line}`}</AppText>
          ))}
        </View>
        <CheckRow
          label="Elenco completo dei rifornimenti"
          subtitle="Data, km, litri e importo di ognuno. Il riepilogo dei consumi c'è sempre."
          checked={includeFuelList}
          onToggle={() => setIncludeFuelList((v) => !v)}
        />
      </Card>

      <Card style={{ gap: SPACING.sm }}>
        <AppText variant="label">Prima di inviarlo</AppText>
        <AppText color={palette.textSecondary}>
          C&apos;è la foto dell&apos;auto, se l&apos;hai messa; le foto degli interventi no. Se hai inserito la targa, è scritta nel PDF. «Condividi o stampa» apre il menu di Android:
          stampa, Drive, WhatsApp, Gmail…
        </AppText>
      </Card>

      {busy ? (
        <AppText variant="caption" style={styles.center}>
          Preparazione del PDF…
        </AppText>
      ) : null}
      <Button label="Salva sul telefono" icon="save" onPress={() => saveToPhone(false)} disabled={busy} />
      {folder ? (
        <View style={styles.folderRow}>
          <AppText variant="caption" style={styles.flex}>{`Cartella: ${folder}`}</AppText>
          <Button label="Cambia cartella" icon="folder" variant="ghost" onPress={() => saveToPhone(true)} disabled={busy} />
        </View>
      ) : null}
      <Button label="Condividi o stampa" icon="share" variant="secondary" onPress={share} disabled={busy} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { textAlign: 'center' },
  folderRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
});
