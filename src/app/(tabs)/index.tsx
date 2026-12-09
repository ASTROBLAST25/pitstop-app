/**
 * Home (SPEC.md §6.2, S1): scheda del veicolo (km attuali, data dell'ultima lettura, media km/giorno),
 * avvisi (dati da completare, km vecchi, media non disponibile), le 5 scadenze più urgenti
 * e gli altri veicoli con il numero di scadenze urgenti.
 * Se le notifiche non sono consentite c'è un avviso fisso con "Attiva" (SPEC.md §6.3).
 * Alla prima apertura dopo il primo avvio si mostra, una volta sola, la spiegazione delle notifiche.
 * Avvisi del backup (SPEC.md §9.4, S1): nessun backup da più di 30 giorni, backup automatico su
 * Drive che non riesce da 3 volte; mentre il backup automatico lavora, una riga discreta lo dice.
 */
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { AUTO_BACKUP_WARN_AFTER_FAILURES, isBackupOld } from '@/backup/auto';
import { useBackupActivity } from '@/backup/service';
import { DueRow, TagliandoRow } from '@/components/due-row';
import { AppText, Button, Card, Icon, ListRow, Screen, SectionTitle, type IconName } from '@/components/ui';
import { countUrgent } from '@/db/dues';
import { useDb } from '@/db/provider';
import { getSetting, SETTING_KEYS } from '@/db/settings';
import { now, today } from '@/domain/clock';
import { formatDate, formatKm } from '@/domain/format';
import { fuelLogEnabled } from '@/domain/fuel';
import { describeRate } from '@/domain/schedule';
import { FUEL_LABELS, vehicleDescription } from '@/domain/vehicle';
import { getPermission } from '@/notifications/system';
import { useNotificationPermission } from '@/notifications/use-permission';
import { useAppState } from '@/state/app-state';
import { useVehicleDues } from '@/state/use-dues';
import { RADIUS, SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

export default function HomeScreen() {
  const db = useDb();
  const palette = usePalette();
  const { selectedVehicle, activeVehicles, vehicles, selectVehicle, dataVersion } = useAppState();
  const vehicleId = selectedVehicle?.id ?? null;
  const { dues } = useVehicleDues(vehicleId);
  const [urgentByVehicle, setUrgentByVehicle] = useState<Record<string, number>>({});
  const { permission, activate } = useNotificationPermission();
  const backupActivity = useBackupActivity();
  const [backupWarning, setBackupWarning] = useState<{ old: boolean; failures: number; error: string | null }>({
    old: false,
    failures: 0,
    error: null,
  });

  useFocusEffect(
    useCallback(() => {
      let active = true;
      (async () => {
        const [lastBackupAt, firstLaunchDoneAt, failures, error] = await Promise.all([
          getSetting<string>(db, SETTING_KEYS.lastBackupAt),
          getSetting<string>(db, SETTING_KEYS.firstLaunchDoneAt),
          getSetting<number>(db, SETTING_KEYS.driveFailures),
          getSetting<string>(db, SETTING_KEYS.driveLastError),
        ]);
        if (active) setBackupWarning({ old: isBackupOld(lastBackupAt, firstLaunchDoneAt, now()), failures: failures ?? 0, error });
      })().catch(() => undefined);
      return () => {
        active = false;
      };
      // dataVersion e backupActivity: si rilegge dopo un ripristino e alla fine di un backup automatico.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [db, dataVersion, backupActivity]),
  );

  // Fine del primo avvio: spiegazione delle notifiche e richiesta del permesso, una volta sola.
  useFocusEffect(
    useCallback(() => {
      let active = true;
      (async () => {
        const [shown, current] = await Promise.all([getSetting<boolean>(db, SETTING_KEYS.notificationIntroShown), getPermission()]);
        if (active && shown !== true && current === 'da_chiedere') router.push('/notifiche-intro');
      })().catch(() => undefined);
      return () => {
        active = false;
      };
    }, [db]),
  );

  const otherIds = activeVehicles.filter((v) => v.id !== vehicleId).map((v) => v.id).join(',');
  useFocusEffect(
    useCallback(() => {
      let active = true;
      (async () => {
        const day = today();
        const counts: Record<string, number> = {};
        for (const id of otherIds ? otherIds.split(',') : []) counts[id] = await countUrgent(db, id, day);
        if (active) setUrgentByVehicle(counts);
      })();
      return () => {
        active = false;
      };
      // dataVersion: ricarica dopo ogni modifica ai dati
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [db, otherIds, dataVersion]),
  );

  if (!selectedVehicle) {
    return (
      <Screen>
        <Card>
          <AppText variant="subtitle">Nessun veicolo attivo</AppText>
          <AppText color={palette.textSecondary}>
            {vehicles.length > 0
              ? 'Tutti i tuoi veicoli sono archiviati. Puoi ripristinarne uno o aggiungerne uno nuovo.'
              : 'Aggiungi un veicolo per iniziare.'}
          </AppText>
          <Button label="Aggiungi un veicolo" icon="add" onPress={() => router.push('/veicoli/nuovo')} />
          {vehicles.length > 0 ? (
            <Button label="Gestisci veicoli" variant="secondary" onPress={() => router.push('/veicoli')} />
          ) : null}
        </Card>
      </Screen>
    );
  }

  const others = activeVehicles.filter((v) => v.id !== selectedVehicle.id);
  const noPlansYet = dues !== null && dues.plans.length + dues.inactivePlans.length === 0;
  const openWizard = () => router.push({ pathname: '/configura/[vehicleId]', params: { vehicleId: selectedVehicle.id } });

  return (
    <Screen>
      <Card>
        <AppText variant="title">{selectedVehicle.name}</AppText>
        <AppText color={palette.textSecondary}>{vehicleDescription(selectedVehicle)}</AppText>
        <View style={styles.badges}>
          {selectedVehicle.plate ? <Badge text={selectedVehicle.plate} /> : null}
          <Badge text={FUEL_LABELS[selectedVehicle.fuelType]} />
        </View>
        <View style={styles.km}>
          <Icon name="speed" size={28} color={palette.primary} />
          <View style={styles.flex}>
            <AppText variant="big">{dues?.kmNow != null ? formatKm(dues.kmNow) : '—'}</AppText>
            {dues?.lastReadingDate ? <AppText variant="caption">{`Ultimo dato del ${formatDate(dues.lastReadingDate)}`}</AppText> : null}
            {dues ? <AppText variant="caption">{describeRate(dues.rate)}</AppText> : null}
          </View>
        </View>
        {fuelLogEnabled(selectedVehicle.fuelType) ? (
          <>
            <Button label="Aggiorna km" icon="speed" onPress={() => router.push('/km')} />
            <View style={styles.buttons}>
              <View style={styles.flex}>
                <Button label="Intervento" icon="add" variant="secondary" onPress={() => router.push('/intervento/nuovo')} />
              </View>
              <View style={styles.flex}>
                <Button
                  label="Rifornimento"
                  icon="local_gas_station"
                  variant="secondary"
                  onPress={() => router.push('/rifornimento/nuovo')}
                />
              </View>
            </View>
          </>
        ) : (
          <View style={styles.buttons}>
            <View style={styles.flex}>
              <Button label="Aggiorna km" icon="speed" onPress={() => router.push('/km')} />
            </View>
            <View style={styles.flex}>
              <Button label="Intervento" icon="add" variant="secondary" onPress={() => router.push('/intervento/nuovo')} />
            </View>
          </View>
        )}
        <Button
          label="Modifica veicolo"
          icon="edit"
          variant="ghost"
          onPress={() => router.push({ pathname: '/veicoli/[id]', params: { id: selectedVehicle.id } })}
        />
      </Card>

      {permission !== null && permission !== 'concesso' ? (
        <Warning
          icon="notifications_off"
          color={palette.warning}
          text="Notifiche disattivate: vedi le scadenze solo aprendo l'app."
          action="Attiva"
          onPress={activate}
        />
      ) : null}
      {backupActivity === 'auto' ? (
        <View style={styles.backupRunning}>
          <ActivityIndicator size="small" color={palette.textSecondary} />
          <AppText variant="caption">Backup su Google Drive in corso…</AppText>
        </View>
      ) : null}
      {backupWarning.failures >= AUTO_BACKUP_WARN_AFTER_FAILURES ? (
        <Warning
          icon="cloud_off"
          color={palette.warning}
          text={`Il backup automatico su Google Drive non riesce da ${backupWarning.failures} tentativi.${backupWarning.error ? ` ${backupWarning.error}` : ''}`}
          action="Apri Backup"
          onPress={() => router.push('/impostazioni/backup')}
        />
      ) : backupWarning.old ? (
        <Warning
          icon="backup"
          color={palette.warning}
          text="Nessun backup da più di 30 giorni: se il telefono si rompe o disinstalli l'app, i dati si perdono."
          action="Fai un backup"
          onPress={() => router.push('/impostazioni/backup')}
        />
      ) : null}
      {noPlansYet ? (
        <Warning
          icon="playlist_add"
          color={palette.primary}
          text={`Nessun piano di manutenzione: nella scheda Scadenze puoi creare quelli di solito previsti per un'auto ${FUEL_LABELS[selectedVehicle.fuelType].toLowerCase()}.`}
          action="Vai alle scadenze"
          onPress={() => router.push('/scadenze')}
        />
      ) : null}
      {dues && dues.incompleteCount > 0 ? (
        <Warning
          icon="edit_calendar"
          color={palette.muted}
          text={`${dues.incompleteCount} ${dues.incompleteCount === 1 ? 'voce è' : 'voci sono'} da completare: senza la data dell'ultima volta non posso calcolare la scadenza.`}
          action="Completa ora"
          onPress={openWizard}
        />
      ) : null}
      {dues?.kmStale && dues.lastReadingDate ? (
        <Warning
          icon="speed"
          color={palette.warning}
          text={`I km non sono aggiornati dal ${formatDate(dues.lastReadingDate)}.`}
          action="Aggiorna km"
          onPress={() => router.push('/km')}
        />
      ) : null}
      {dues?.needsRate ? (
        <Warning
          icon="info"
          color={palette.warning}
          text="Aggiorna i km per stimare le scadenze a km: servono due letture distanti almeno 30 giorni."
          action="Aggiorna km"
          onPress={() => router.push('/km')}
        />
      ) : null}

      <Card>
        <View style={styles.cardTitle}>
          <Icon name="event" color={palette.textSecondary} />
          <AppText variant="subtitle" style={styles.flex}>
            Prossime scadenze
          </AppText>
        </View>
        {dues === null ? null : dues.next.length === 0 ? (
          <AppText color={palette.textSecondary}>
            Nessuna scadenza con una data. Aggiungi piani di manutenzione e scadenze dalla scheda Scadenze.
          </AppText>
        ) : (
          dues.next.map((due) =>
            due.kind === 'tagliando' ? (
              <TagliandoRow
                key={due.id}
                due={due}
                today={dues.today}
                compact
                onPress={() => router.navigate({ pathname: '/scadenze', params: { apri: `tagliando-${due.id}` } })}
              />
            ) : (
              <DueRow key={due.id} due={due} today={dues.today} compact />
            ),
          )
        )}
        <Button label="Tutte le scadenze" variant="ghost" onPress={() => router.push('/scadenze')} />
      </Card>

      {others.length > 0 ? (
        <View>
          <SectionTitle>Altri veicoli</SectionTitle>
          {others.map((v) => {
            const urgent = urgentByVehicle[v.id] ?? 0;
            return (
              <ListRow
                key={v.id}
                icon="directions_car"
                title={v.name}
                subtitle={[
                  v.currentKm !== null ? formatKm(v.currentKm) : null,
                  urgent > 0 ? `${urgent} ${urgent === 1 ? 'scadenza urgente' : 'scadenze urgenti'}` : 'nessuna scadenza urgente',
                ]
                  .filter(Boolean)
                  .join(' · ')}
                onPress={() => selectVehicle(v.id)}
              />
            );
          })}
        </View>
      ) : null}
    </Screen>
  );
}

function Warning({
  icon,
  color,
  text,
  action,
  onPress,
}: {
  icon: IconName;
  color: string;
  text: string;
  action: string;
  onPress: () => void;
}) {
  return (
    <Card>
      <View style={styles.cardTitle}>
        <Icon name={icon} color={color} />
        <AppText style={styles.flex}>{text}</AppText>
      </View>
      <Button label={action} variant="secondary" onPress={onPress} />
    </Card>
  );
}

function Badge({ text }: { text: string }) {
  const palette = usePalette();
  return (
    <View style={[styles.badge, { backgroundColor: palette.surfaceAlt }]}>
      <AppText variant="label">{text}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  backupRunning: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, justifyContent: 'center' },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  badge: { paddingHorizontal: SPACING.md, paddingVertical: SPACING.xs, borderRadius: RADIUS.pill },
  km: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md, marginVertical: SPACING.sm },
  cardTitle: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  buttons: { flexDirection: 'row', gap: SPACING.sm },
  flex: { flex: 1 },
});
