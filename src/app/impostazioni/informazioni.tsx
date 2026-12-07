/** Informazioni: versione dell'app e del database, dove stanno i dati. */
import Constants from 'expo-constants';
import { useEffect, useState } from 'react';

import { AppText, Card, Screen } from '@/components/ui';
import { getSchemaVersion } from '@/db/database';
import { useDb } from '@/db/provider';
import { usePalette } from '@/theme/use-palette';

export default function AboutScreen() {
  const db = useDb();
  const palette = usePalette();
  const [schema, setSchema] = useState<number | null>(null);

  useEffect(() => {
    getSchemaVersion(db).then(setSchema);
  }, [db]);

  const version = Constants.expoConfig?.version ?? '—';

  return (
    <Screen>
      <Card>
        <AppText variant="title">{Constants.expoConfig?.name ?? 'App Garage'}</AppText>
        <AppText color={palette.textSecondary}>{`Versione ${version}`}</AppText>
        <AppText variant="caption">{`Versione del database: ${schema ?? '…'}`}</AppText>
        {__DEV__ ? <AppText variant="caption">Versione di prova (sviluppo)</AppText> : null}
      </Card>
      <Card>
        <AppText variant="subtitle">I tuoi dati</AppText>
        <AppText color={palette.textSecondary}>
          Tutti i dati sono salvati solo su questo telefono. Nessun account e nessun server. Se disinstalli l&apos;app i
          dati vengono cancellati: per questo arriveranno backup e ripristino (fase 5).
        </AppText>
      </Card>
    </Screen>
  );
}
