/**
 * Esporta (v1.1, scelta dell'utente del 09/12/2026, REVISIONE-09-12-2026 §4): una sola voce nelle
 * Impostazioni al posto di "Esporta CSV" e "Report PDF". Dentro le due scelte, che funzionano come
 * prima: il Report PDF (impostazioni/report.tsx) e le tabelle per Excel (impostazioni/esporta.tsx).
 */
import { router } from 'expo-router';

import { AppText, Card, ListRow, Screen } from '@/components/ui';

export default function ExportChoiceScreen() {
  return (
    <Screen>
      <Card style={{ paddingVertical: 0 }}>
        <ListRow
          icon="picture_as_pdf"
          title="Report PDF"
          subtitle="Storico di un'auto da salvare, stampare o inviare"
          onPress={() => router.push('/impostazioni/report')}
        />
        <ListRow
          icon="table_view"
          title="Tabelle per Excel"
          subtitle="I dati di tutte le auto in tabelle da aprire con Excel"
          onPress={() => router.push('/impostazioni/esporta')}
        />
      </Card>
      <AppText variant="caption">
        Non sono un backup: per salvare tutto, foto comprese, usa «Backup e ripristino».
      </AppText>
    </Screen>
  );
}
