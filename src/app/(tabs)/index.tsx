/**
 * Home (SPEC.md §6.2, S1): scheda del veicolo (km attuali, data dell'ultima lettura, media km/giorno),
 * avvisi (dati da completare, km vecchi, media non disponibile), le 5 scadenze più urgenti
 * e gli altri veicoli con il numero di scadenze urgenti.
 * Se le notifiche non sono consentite c'è un avviso fisso con "Attiva" (SPEC.md §6.3).
 * Alla prima apertura dopo il primo avvio si mostra, una volta sola, la spiegazione delle notifiche.
 * Avvisi del backup (SPEC.md §9.4, S1): nessun backup da più di 30 giorni, backup automatico su
 * Drive che non riesce da 3 volte; mentre il backup automatico lavora, una riga discreta lo dice.
 * Dal 09/12/2026 (scelta dell'utente, REVISIONE-09-12-2026 punto 4) più pulita e uguale alle Scadenze:
 * - riga gialla sotto i km, sopra il pulsante «Aggiorna km», solo se i km sono vecchi (dal 22/12/2026
 *   non più quando manca solo la media: aggiornarli subito non la toglieva); la media si scrive solo quando c'è;
 * - «Consumi più del solito» (P111), finché non si tocca «Ho capito»; non c'è per le auto a GPL;
 * - "N voci senza data · Completa" come in fondo alle Scadenze (components/undated-card.tsx);
 * - le prossime scadenze con le righe delle Scadenze (DueLine: pallino, "tra 12 mesi · 30/11/2027").
 */
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { AUTO_BACKUP_WARN_AFTER_FAILURES, isBackupOld } from '@/backup/auto';
import { useBackupActivity } from '@/backup/service';
import { ConsumptionWarning } from '@/components/consumption-warning';
import { DueLine, openDue } from '@/components/due-row';
import { TourTarget } from '@/components/tour-target';
import { UndatedCard } from '@/components/undated-card';
import { VehicleAvatar } from '@/components/vehicle-photo';
import { AppText, Button, Card, Icon, ListRow, Screen, SectionTitle, type IconName } from '@/components/ui';
import { allDuesLabel, countDues, otherCarText, undatedText } from '@/db/dues';
import { listFuelEntries } from '@/db/fuel';
import { useDb } from '@/db/provider';
import { getSetting, setSetting, SETTING_KEYS } from '@/db/settings';
import { now, today, type IsoDate } from '@/domain/clock';
import { consumptionTrend, dismissalDate, showTrendAtHome, type ConsumptionTrend } from '@/domain/consumption-trend';
import { formatKm, withArticle } from '@/domain/format';
import { fuelLogEnabled } from '@/domain/fuel';
import { describeRateShort } from '@/domain/schedule';
import { FUEL_LABELS, vehicleDescription, forCarText } from '@/domain/vehicle';
import { getPermission } from '@/notifications/system';
import { useNotificationPermission } from '@/notifications/use-permission';
import { useAppState } from '@/state/app-state';
import { useVehicleDues } from '@/state/use-dues';
import { RADIUS, SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

/** Larghezza minima di «Intervento» e «Rifornimento» per stare affiancati, con le scritte normali. */
const HALF_BUTTON = 140;

export default function HomeScreen() {
  const db = useDb();
  const palette = usePalette();
  const { selectedVehicle, activeVehicles, vehicles, selectVehicle, dataVersion } = useAppState();
  const vehicleId = selectedVehicle?.id ?? null;
  // Con le scritte molto grandi i due pulsanti vanno uno sotto l'altro.
  const half = { flexGrow: 1, flexBasis: HALF_BUTTON * useWindowDimensions().fontScale };
  const { dues } = useVehicleDues(vehicleId);
  const [duesByVehicle, setDuesByVehicle] = useState<Record<string, { urgent: number; undated: number }>>({});
  const { permission, activate } = useNotificationPermission();
  const backupActivity = useBackupActivity();
  const [backupWarning, setBackupWarning] = useState<{ old: boolean; failures: number; error: string | null }>({
    old: false,
    failures: 0,
    error: null,
  });

  /** Avviso «Consumi più del solito» dell'auto scelta, con il giorno da ricordare per «Ho capito». */
  const [consumption, setConsumption] = useState<{ vehicleId: string; trend: ConsumptionTrend; lastFull: IsoDate } | null>(null);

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

  const fuelType = selectedVehicle?.fuelType ?? null;
  useFocusEffect(
    useCallback(() => {
      let active = true;
      (async () => {
        if (!vehicleId || !fuelType) return;
        const day = today();
        const [entries, dismissed] = await Promise.all([
          listFuelEntries(db, vehicleId),
          getSetting<Record<string, IsoDate>>(db, SETTING_KEYS.consumptionDismissed),
        ]);
        const visible = showTrendAtHome(entries, fuelType, dismissed?.[vehicleId] ?? null, day);
        const trend = visible ? consumptionTrend(entries, fuelType, day) : null;
        const lastFull = dismissalDate(entries, fuelType);
        if (active) setConsumption(trend && lastFull ? { vehicleId, trend, lastFull } : null);
      })().catch(() => undefined);
      return () => {
        active = false;
      };
      // dataVersion: ricarica dopo ogni modifica ai dati
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [db, vehicleId, fuelType, dataVersion]),
  );

  // Fine del primo avvio: spiegazione delle notifiche e richiesta del permesso, una volta sola.
  useFocusEffect(
    useCallback(() => {
      let active = true;
      (async () => {
        const [shown, current, tourSeen] = await Promise.all([
          getSetting<boolean>(db, SETTING_KEYS.notificationIntroShown),
          getPermission(),
          getSetting<boolean>(db, SETTING_KEYS.tourSeen),
        ]);
        // Prima il tutorial (P85): la spiegazione delle notifiche arriva quando si torna alla Home.
        if (active && tourSeen === true && shown !== true && current === 'da_chiedere') router.push('/notifiche-intro');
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
        const counts: Record<string, { urgent: number; undated: number }> = {};
        for (const id of otherIds ? otherIds.split(',') : []) counts[id] = await countDues(db, id, day);
        if (active) setDuesByVehicle(counts);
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
          <AppText variant="subtitle">Nessuna auto attiva</AppText>
          <AppText color={palette.textSecondary}>
            {vehicles.length > 0
              ? 'Tutte le tue auto sono archiviate. Puoi ripristinarne una o aggiungerne una nuova.'
              : "Aggiungi un'auto per iniziare."}
          </AppText>
          <Button label="Aggiungi un'auto" icon="add" onPress={() => router.push('/veicoli/nuovo')} />
          {vehicles.length > 0 ? (
            <Button label="Gestisci auto" variant="secondary" onPress={() => router.push('/veicoli')} />
          ) : null}
        </Card>
      </Screen>
    );
  }

  const dismissConsumption = async (shown: { vehicleId: string; lastFull: IsoDate }) => {
    const dismissed = await getSetting<Record<string, IsoDate>>(db, SETTING_KEYS.consumptionDismissed);
    await setSetting(db, SETTING_KEYS.consumptionDismissed, { ...dismissed, [shown.vehicleId]: shown.lastFull });
    setConsumption(null);
  };

  const others = activeVehicles.filter((v) => v.id !== selectedVehicle.id);
  const noPlansYet = dues !== null && dues.plans.length + dues.inactivePlans.length === 0;
  const undated = dues && dues.incompleteCount > 0 ? undatedText(dues.undated) : null;
  // Auto senza niente: basta l'avviso «Nessuna scadenza», senza il riquadro vuoto che ripete la cosa.
  const nothingYet = noPlansYet && dues?.next.length === 0;
  const kmStale = !!dues && dues.kmStale && dues.lastReadingDate !== null;

  return (
    // Cambiando auto da «Altre auto» la pagina torna in cima (P104).
    <Screen topKey={selectedVehicle.id}>
      <Card>
        <View style={styles.vehicleHead}>
          {/* Foto dell'auto (v1.4, P62): toccandola si aggiunge o si cambia. */}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={selectedVehicle.photoFile ? "Foto dell'auto. Tocca per cambiarla." : "Aggiungi una foto dell'auto"}
            hitSlop={6}
            onPress={() => router.push({ pathname: '/foto-auto', params: { id: selectedVehicle.id } })}>
            <VehicleAvatar photoFile={selectedVehicle.photoFile} size={56} />
          </Pressable>
          {/* Modifica auto: matita accanto al nome, si tocca tutto il blocco (scelta dell'utente del 30/12/2026). */}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Modifica auto: ${selectedVehicle.name}, ${vehicleDescription(selectedVehicle)}`}
            onPress={() => router.push({ pathname: '/veicoli/[id]', params: { id: selectedVehicle.id } })}
            android_ripple={{ color: palette.surfaceAlt }}
            style={styles.vehicleText}>
            {/* La matita sta nel testo, così segue l'ultima parola anche con il nome su due righe. */}
            <AppText variant="title">
              {selectedVehicle.name}
              {'\u00a0'}
              <Icon name="edit" size={20} color={palette.primary} />
            </AppText>
            {/* L'anno va a capo insieme al punto che lo precede. */}
            <AppText color={palette.textSecondary}>{vehicleDescription(selectedVehicle).replace(' · ', '\u00a0·\u00a0')}</AppText>
          </Pressable>
          {/* Scheda tecnica (P124, idea dell'utente): i dati per gommista e ricambista. */}
          <TourTarget name="scheda">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Scheda tecnica"
              accessibilityHint="Gomme, olio, batteria e lampadine di questa auto"
              onPress={() => router.push({ pathname: '/scheda/[vehicleId]', params: { vehicleId: selectedVehicle.id } })}
              android_ripple={{ color: palette.surfaceAlt, borderless: true }}
              style={styles.headButton}>
              <Icon name="info" size={26} color={palette.primary} />
            </Pressable>
          </TourTarget>
        </View>
        <View style={styles.badges}>
          {selectedVehicle.plate ? <Badge text={selectedVehicle.plate} /> : null}
          <Badge text={FUEL_LABELS[selectedVehicle.fuelType]} />
        </View>
        {/* Toccando i km si apre lo Storico dei km (20/12/2026). */}
        <Pressable
          accessibilityRole="button"
          accessibilityHint="Apre lo storico dei km"
          onPress={() => router.push('/storico-km')}
          android_ripple={{ color: palette.surfaceAlt }}
          style={styles.km}>
          <Icon name="speed" size={28} color={palette.primary} />
          <View style={styles.flex}>
            <AppText variant="big" fit>{dues?.kmNow != null ? formatKm(dues.kmNow) : '—'}</AppText>
            {dues?.lastReadingDate ? <AppText variant="caption">{`Ultimo dato ${withArticle('del', dues.lastReadingDate)}`}</AppText> : null}
            {dues?.rate ? <AppText variant="caption">{describeRateShort(dues.rate)}</AppText> : null}
          </View>
          <Icon name="chevron_right" color={palette.muted} />
        </Pressable>
        {kmStale ? (
          <View style={styles.kmHint}>
            <Icon name="warning" size={18} color={palette.warning} />
            <AppText color={palette.warning} style={[styles.bold, styles.flex]}>
              Aggiorna i km per stimare meglio le scadenze
            </AppText>
          </View>
        ) : null}
        {fuelLogEnabled(selectedVehicle.fuelType) ? (
          <>
            <TourTarget name="km">
              <Button label="Aggiorna km" icon="speed" onPress={() => router.push('/km')} />
            </TourTarget>
            <View style={styles.buttons}>
              <View style={half}>
                <Button label="Intervento" icon="build" plus variant="secondary" onPress={() => router.push('/intervento/nuovo')} />
              </View>
              <View style={half}>
                <Button label="Rifornimento" icon="local_gas_station" plus variant="secondary" onPress={() => router.push('/rifornimento/nuovo')} />
              </View>
            </View>
          </>
        ) : (
          <View style={styles.buttons}>
            <View style={half}>
              <Button label="Aggiorna km" icon="speed" onPress={() => router.push('/km')} />
            </View>
            <View style={half}>
              <Button label="Intervento" icon="build" plus variant="secondary" onPress={() => router.push('/intervento/nuovo')} />
            </View>
          </View>
        )}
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
          text={`Nessuna scadenza: nella scheda Scadenze puoi creare quelle di base per ${forCarText(selectedVehicle.fuelType)}.`}
          action="Vai alle scadenze"
          onPress={() => router.push('/scadenze')}
        />
      ) : null}
      {consumption?.vehicleId === selectedVehicle.id ? (
        <ConsumptionWarning trend={consumption.trend}>
          <View style={styles.buttons}>
            <View style={styles.flex}>
              <Button label="Dettagli" variant="secondary" onPress={() => router.push('/rifornimento/consumi')} />
            </View>
            <View style={styles.flex}>
              <Button label="Ho capito" variant="secondary" onPress={() => dismissConsumption(consumption)} />
            </View>
          </View>
        </ConsumptionWarning>
      ) : null}
      {undated ? <UndatedCard title={undated.title} caption={undated.caption} vehicleId={selectedVehicle.id} from="home" /> : null}

      {nothingYet ? null : (
        <Card>
          <View style={styles.cardTitle}>
            <Icon name="event" color={palette.textSecondary} />
            <AppText variant="subtitle" style={styles.flex}>
              Prossime scadenze
            </AppText>
          </View>
          {dues === null ? null : dues.next.length === 0 ? (
            <AppText color={palette.textSecondary}>
              {undated
                ? 'Nessuna scadenza con una data. Tocca «Completa» qui sopra per inserire le date.'
                : 'Nessuna scadenza con una data. Aggiungile dalla scheda Scadenze con il pulsante «+».'}
            </AppText>
          ) : (
            dues.next.map((due) => (
              <DueLine
                key={`${due.kind}-${due.id}`}
                due={due}
                today={dues.today}
                onPress={() => openDue(due, selectedVehicle.id)}
              />
            ))
          )}
          <Button label={dues ? allDuesLabel(dues) : 'Tutte le scadenze'} variant="ghost" onPress={() => router.push('/scadenze')} />
        </Card>
      )}

      {others.length > 0 ? (
        <View>
          <SectionTitle>Altre auto</SectionTitle>
          {others.map((v) => {
            const counts = duesByVehicle[v.id] ?? { urgent: 0, undated: 0 };
            return (
              <ListRow
                key={v.id}
                leading={<VehicleAvatar photoFile={v.photoFile} size={36} />}
                title={v.name}
                subtitle={[
                  v.currentKm !== null ? formatKm(v.currentKm) : null,
                  otherCarText(counts),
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
  vehicleHead: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  vehicleText: { flex: 1, minHeight: 48, justifyContent: 'center' },
  headButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  badge: { paddingHorizontal: SPACING.md, paddingVertical: SPACING.xs, borderRadius: RADIUS.pill },
  km: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md, marginVertical: SPACING.sm, minHeight: 48 },
  kmHint: { flexDirection: 'row', alignItems: 'flex-start', gap: SPACING.xs, marginBottom: SPACING.xs },
  bold: { fontWeight: '600' },
  cardTitle: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  flex: { flex: 1 },
});
