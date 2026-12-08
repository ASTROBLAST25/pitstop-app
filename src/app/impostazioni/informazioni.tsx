/**
 * Informazioni (SPEC.md §6.2, S17): versione dell'app e del database, quanti dati ci sono,
 * spazio occupato dalle foto, dove stanno i dati. Dalla v1.1 anche la voce "Novità" (S21).
 */
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { AppText, Card, ListRow, Screen } from '@/components/ui';
import { getSchemaVersion } from '@/db/database';
import { useDb } from '@/db/provider';
import { getDataStats } from '@/db/services';
import { APP_NAME } from '@/domain/app-name';
import { groupThousands } from '@/domain/format';
import { VEHICLE_TEMPLATES } from '@/domain/templates';
import { SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

interface Info {
  schema: number;
  vehicles: number;
  services: number;
  photos: number;
  photoBytes: number;
  plans: number;
  deadlines: number;
  fuel: number;
}

function formatMegabytes(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
}

export default function AboutScreen() {
  const db = useDb();
  const palette = usePalette();
  const [info, setInfo] = useState<Info | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([getSchemaVersion(db), getDataStats(db)]).then(([schema, stats]) => {
      if (active) setInfo({ schema, ...stats });
    });
    return () => {
      active = false;
    };
  }, [db]);

  const version = Constants.expoConfig?.version ?? '—';
  const rows: [string, string][] = info
    ? [
        ['Veicoli', groupThousands(info.vehicles)],
        ['Interventi', groupThousands(info.services)],
        ['Foto', groupThousands(info.photos)],
        ['Rifornimenti', groupThousands(info.fuel)],
        ['Piani di manutenzione', groupThousands(info.plans)],
        ['Scadenze (anche passate)', groupThousands(info.deadlines)],
        ['Spazio delle foto', formatMegabytes(info.photoBytes)],
      ]
    : [];

  return (
    <Screen>
      <Card>
        <AppText variant="title">{Constants.expoConfig?.name ?? APP_NAME}</AppText>
        <AppText color={palette.textSecondary}>{`Versione ${version}`}</AppText>
        <AppText variant="caption">{`Versione del database: ${info?.schema ?? '…'}`}</AppText>
        {__DEV__ ? <AppText variant="caption">Versione di prova (sviluppo)</AppText> : null}
      </Card>
      <Card style={{ paddingVertical: 0 }}>
        <ListRow icon="campaign" title="Novità" subtitle="Cosa è cambiato in ogni versione" onPress={() => router.push('/novita')} />
      </Card>
      <Card>
        <AppText variant="subtitle">Dati salvati</AppText>
        {rows.map(([label, value]) => (
          <View key={label} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: SPACING.md }}>
            <AppText color={palette.textSecondary}>{label}</AppText>
            <AppText>{value}</AppText>
          </View>
        ))}
      </Card>
      <Card style={{ gap: SPACING.sm }}>
        <AppText variant="subtitle">Modelli di manutenzione</AppText>
        {VEHICLE_TEMPLATES.map((t) => (
          <View key={t.key}>
            <AppText>{t.label}</AppText>
            <AppText variant="caption">{t.source}</AppText>
          </View>
        ))}
        <AppText variant="caption">Confronta i valori con il libretto o con l&apos;officina: nell&apos;app restano modificabili.</AppText>
      </Card>
      <Card>
        <AppText variant="subtitle">I tuoi dati</AppText>
        <AppText color={palette.textSecondary}>
          Tutti i dati sono salvati solo su questo telefono. Nessun account e nessun server. Se disinstalli l&apos;app i
          dati vengono cancellati: per questo fai spesso un backup (Impostazioni → Backup).
        </AppText>
      </Card>
    </Screen>
  );
}
