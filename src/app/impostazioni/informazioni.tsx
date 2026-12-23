/**
 * Informazioni (SPEC.md §6.2, S17): versione dell'app e del database, quanti dati ci sono,
 * spazio occupato dalle foto, dove stanno i dati. Dalla v1.1 anche la voce "Novità" (S21) e come
 * aggiungere il widget sulla schermata Home (§9.7: prima lo spiegava solo la pagina Novità).
 * Dalla v1.3 anche "Invia un feedback" (P61).
 * Dalla v1.2 anche "Rivedi il tutorial" (P60) e "Cerca aggiornamenti" (P59, solo nell'app vera): chiede a GitHub se c'è una versione più nuova.
 */
import Constants from 'expo-constants';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';

import { toast } from '@/components/confirm';
import { AppText, Card, Icon, ListRow, Screen } from '@/components/ui';
import { getSchemaVersion } from '@/db/database';
import { useDb } from '@/db/provider';
import { getDataStats } from '@/db/services';
import { APP_NAME } from '@/domain/app-name';
import { groupThousands } from '@/domain/format';
import { checkForUpdateNow } from '@/state/update-check';
import { readErrors } from '@/storage/error-log';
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
  /** "Cerca aggiornamenti": la scritta sotto il titolo (null = quella di base). */
  const [updateStatus, setUpdateStatus] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  // Errori registrati (v1.4, P65): si rileggono tornando qui, dopo "Cancella".
  const [errorCount, setErrorCount] = useState(0);
  useFocusEffect(useCallback(() => setErrorCount(readErrors().length), []));

  useEffect(() => {
    let active = true;
    Promise.all([getSchemaVersion(db), getDataStats(db)]).then(([schema, stats]) => {
      if (active) setInfo({ schema, ...stats });
    });
    return () => {
      active = false;
    };
  }, [db]);

  const searchUpdate = async () => {
    setChecking(true);
    setUpdateStatus('Controllo su GitHub…');
    try {
      const result = await checkForUpdateNow(db);
      if (result === 'nuova') {
        setUpdateStatus(null);
        router.push('/aggiornamento');
      } else {
        setUpdateStatus('Hai già l\'ultima versione.');
        toast('Hai già l\'ultima versione');
      }
    } catch {
      setUpdateStatus('Controllo non riuscito: serve internet. Riprova.');
    } finally {
      setChecking(false);
    }
  };

  const version = Constants.expoConfig?.version ?? '—';
  const appName = Constants.expoConfig?.name ?? APP_NAME;
  const widgetSteps = [
    'Tieni premuto su uno spazio vuoto della schermata Home del telefono.',
    `Tocca «Widget» e cerca ${appName}.`,
    'Tieni premuto «Prossime scadenze» e trascinalo dove vuoi.',
  ];
  const rows: [string, string][] = info
    ? [
        ['Auto', groupThousands(info.vehicles)],
        ['Interventi', groupThousands(info.services)],
        ['Foto', groupThousands(info.photos)],
        ['Rifornimenti', groupThousands(info.fuel)],
        ['Lavori', groupThousands(info.plans)],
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
        <ListRow
          icon="mail"
          title="Invia un feedback"
          subtitle="Scrivi a chi fa PitStop"
          onPress={() => router.push('/suggerimento')}
        />
        <ListRow icon="school" title="Rivedi il tutorial" subtitle="Un giro dell'app in 8 passi" onPress={() => router.push({ pathname: '/tutorial', params: { subito: '1' } })} />
        <ListRow
          icon="bug_report"
          title={`Errori registrati · ${errorCount === 0 ? 'nessuno' : errorCount}`}
          subtitle="Cosa è successo quando l'app è andata in errore"
          onPress={() => router.push('/errori')}
        />
        {/* Solo nell'app vera: in "PitStop (dev)" c'è il pulsante di prova negli strumenti sviluppatore. */}
        {__DEV__ ? null : (
          <ListRow
            icon="system_update"
            title="Cerca aggiornamenti"
            subtitle={updateStatus ?? 'Controlla se su GitHub c\'è una versione più nuova'}
            onPress={searchUpdate}
            disabled={checking}
          />
        )}
      </Card>
      <Card style={{ gap: SPACING.sm }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: SPACING.sm }}>
          <Icon name="widgets" color={palette.primary} />
          <AppText variant="subtitle" style={{ flex: 1 }}>
            Widget sulla schermata Home
          </AppText>
        </View>
        <AppText color={palette.textSecondary}>Le prossime scadenze dell&apos;auto selezionata, senza aprire l&apos;app.</AppText>
        {widgetSteps.map((step, index) => (
          <View key={step} style={{ flexDirection: 'row', gap: SPACING.sm }}>
            <AppText color={palette.textSecondary}>{`${index + 1}.`}</AppText>
            <AppText style={{ flex: 1 }}>{step}</AppText>
          </View>
        ))}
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
      <Card>
        <AppText variant="subtitle">I tuoi dati</AppText>
        <AppText color={palette.textSecondary}>
          PitStop non ha server e non ti chiede di registrarti. I dati restano sul telefono, a meno che sia tu a mandarli
          fuori (per esempio con un backup o con Google Drive). Se disinstalli l&apos;app i dati vengono eliminati: per
          questo fai spesso un backup (Impostazioni → Backup e ripristino).
        </AppText>
      </Card>
    </Screen>
  );
}
