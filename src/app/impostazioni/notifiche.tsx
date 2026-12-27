/**
 * Notifiche (SPEC.md §6.2 S14, §7.5): stato del permesso, ora degli avvisi, il controllo del mese
 * (v1.1, P58: spento finché non lo accendi), preavvisi in uso, consigli sul risparmio batteria e
 * sull'arresto forzato.
 * Azioni: "Invia notifica di prova", "Apri impostazioni di sistema".
 */
import Constants from 'expo-constants';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';

import { notify } from '@/components/confirm';
import { AppText, Button, Card, Icon, Screen, SwitchRow } from '@/components/ui';
import { useDb } from '@/db/provider';
import { getSetting, setSetting, SETTING_KEYS } from '@/db/settings';
import { APP_NAME } from '@/domain/app-name';
import { formatDate } from '@/domain/format';
import { requestReschedule } from '@/notifications/scheduler';
import { listScheduled, sendTestNotificationNow, TEST_NOTIFICATION_ID } from '@/notifications/system';
import { useNotificationPermission } from '@/notifications/use-permission';
import { useAppState } from '@/state/app-state';
import { SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

// Corte apposta: il promemoria dei km e il controllo del mese sono già spiegati nei loro interruttori.
const RULES = [
  'A data (revisione, bollo…): 30 e 7 giorni prima, e il giorno stesso.',
  'Ogni 1 o 2 mesi (es. rate): 7 giorni prima e il giorno stesso.',
  'A km: quando mancano circa 2.000 km e quando forse li hai raggiunti, secondo la tua media.',
  'Tagliando: un solo avviso. I suoi lavori avvisano da soli solo se scadono prima.',
  'Scadute: ogni 7 giorni, finché non le segni come fatte.',
  'Al massimo una notifica al giorno, con tutti gli avvisi insieme.',
];

export default function NotificationsScreen() {
  // Nome come compare nell'elenco delle app di Android ("PitStop" o "PitStop (dev)").
  const label = Constants.expoConfig?.name ?? APP_NAME;
  const palette = usePalette();
  const db = useDb();
  const { dataVersion } = useAppState();
  const [monthlyCheck, setMonthlyCheck] = useState<boolean | null>(null);
  const [kmReminder, setKmReminder] = useState<boolean | null>(null);
  const [yearRecap, setYearRecap] = useState<boolean | null>(null);
  const { permission, activate } = useNotificationPermission();
  // Le regole si leggono di rado: chiuse a ogni apertura, così gli interruttori si vedono subito.
  const [rulesOpen, setRulesOpen] = useState(false);
  const [upcoming, setUpcoming] = useState<{ count: number; next: string | null } | null>(null);

  const loadUpcoming = useCallback(async () => {
    try {
      const list = (await listScheduled()).filter((n) => n.id !== TEST_NOTIFICATION_ID && n.date !== null);
      setUpcoming({ count: list.length, next: list[0]?.date ?? null });
    } catch {
      setUpcoming(null);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadUpcoming();
      getSetting<boolean>(db, SETTING_KEYS.monthlyCheck).then((on) => setMonthlyCheck(on === true));
      // Promemoria dei km: acceso finché non lo si spegne (v1.4, P63).
      getSetting<boolean>(db, SETTING_KEYS.kmReminder).then((on) => setKmReminder(on !== false));
      // Il tuo anno: acceso finché non lo si spegne (v1.6, P79).
      getSetting<boolean>(db, SETTING_KEYS.yearRecap).then((on) => setYearRecap(on !== false));
      // dataVersion: dopo ogni modifica le notifiche vengono riprogrammate
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [loadUpcoming, db, dataVersion]),
  );

  const toggleKmReminder = async () => {
    const on = !kmReminder;
    setKmReminder(on);
    try {
      await setSetting(db, SETTING_KEYS.kmReminder, on);
      await requestReschedule(db);
      await loadUpcoming();
    } catch (e) {
      setKmReminder(!on);
      notify('Operazione non riuscita', e instanceof Error ? e.message : String(e));
    }
  };

  const toggleYearRecap = async () => {
    const on = !yearRecap;
    setYearRecap(on);
    try {
      await setSetting(db, SETTING_KEYS.yearRecap, on);
      await requestReschedule(db);
      await loadUpcoming();
    } catch (e) {
      setYearRecap(!on);
      notify('Operazione non riuscita', e instanceof Error ? e.message : String(e));
    }
  };

  const toggleMonthlyCheck = async () => {
    const on = !monthlyCheck;
    setMonthlyCheck(on);
    try {
      await setSetting(db, SETTING_KEYS.monthlyCheck, on);
      await requestReschedule(db);
      await loadUpcoming();
    } catch (e) {
      setMonthlyCheck(!on);
      notify('Operazione non riuscita', e instanceof Error ? e.message : String(e));
    }
  };

  const enable = async () => {
    await activate();
    await loadUpcoming();
  };

  const sendTest = async () => {
    try {
      const p = permission === 'concesso' ? permission : await activate();
      if (p !== 'concesso') return;
      await sendTestNotificationNow();
    } catch (e) {
      notify('Operazione non riuscita', e instanceof Error ? e.message : String(e));
    }
  };

  const status =
    permission === 'concesso'
      ? { icon: 'notifications_active' as const, color: palette.success, title: 'Notifiche attive' }
      : permission === 'negato'
        ? { icon: 'notifications_off' as const, color: palette.danger, title: 'Notifiche disattivate' }
        : { icon: 'notifications' as const, color: palette.warning, title: 'Notifiche non ancora attivate' };

  return (
    <Screen>
      <Card style={{ gap: SPACING.sm }}>
        <View style={styles.row}>
          <Icon name={status.icon} color={status.color} />
          <AppText variant="subtitle" style={styles.flex}>
            {permission === null ? 'Controllo in corso…' : status.title}
          </AppText>
        </View>
        {permission === 'concesso' ? (
          <>
            <AppText>Gli avvisi arrivano verso le 9:00. Android può consegnarli con qualche minuto di ritardo.</AppText>
            {upcoming ? (
              <AppText variant="caption">
                {upcoming.count === 0
                  ? 'Per ora non ci sono avvisi da programmare.'
                  : `Avvisi programmati: ${upcoming.count}${upcoming.next ? `. Il prossimo: ${formatDate(upcoming.next)} verso le 9:00.` : '.'}`}
              </AppText>
            ) : null}
          </>
        ) : permission === 'negato' ? (
          <AppText>
            Vedi le scadenze solo aprendo l&apos;app. Le notifiche si possono riattivare solo dalle impostazioni di Android: App →
            {label} → Notifiche.
          </AppText>
        ) : permission === 'da_chiedere' ? (
          <AppText>Consenti le notifiche per ricevere gli avvisi delle scadenze anche ad app chiusa.</AppText>
        ) : null}
        {permission === 'da_chiedere' ? <Button label="Consenti le notifiche" icon="notifications" onPress={enable} /> : null}
        {permission === 'negato' ? (
          <Button label="Apri impostazioni di sistema" icon="settings" onPress={() => Linking.openSettings()} />
        ) : null}
      </Card>

      <Card style={{ gap: SPACING.sm }}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: rulesOpen }}
          onPress={() => setRulesOpen((o) => !o)}
          style={styles.rulesHeader}>
          <AppText variant="subtitle" style={styles.flex}>
            Quando arrivano gli avvisi
          </AppText>
          <Icon name={rulesOpen ? 'expand_less' : 'expand_more'} color={palette.textSecondary} />
        </Pressable>
        {rulesOpen ? (
          <>
            {RULES.map((rule) => (
              <View key={rule} style={styles.bullet}>
                <AppText color={palette.textSecondary}>•</AppText>
                <AppText style={styles.flex}>{rule}</AppText>
              </View>
            ))}
            <AppText variant="caption">Lavori e scadenze senza data non mandano avvisi: compaiono solo nell&apos;app.</AppText>
          </>
        ) : null}
      </Card>

      <Card style={{ gap: SPACING.sm }}>
        <AppText variant="subtitle">Promemoria dei km</AppText>
        {kmReminder !== null ? (
          <SwitchRow
            label="Ricordami di aggiornare i km"
            subtitle="Se non inserisci i km di un'auto da 30 giorni, un avviso, poi ogni 30 giorni; toccandolo si apre «Aggiorna km». Solo per le auto con lavori a km."
            checked={kmReminder}
            onToggle={toggleKmReminder}
          />
        ) : null}
      </Card>

      <Card style={{ gap: SPACING.sm }}>
        <AppText variant="subtitle">Controllo del mese</AppText>
        {monthlyCheck !== null ? (
          <SwitchRow
            label="Ricordami il controllo del mese"
            subtitle="Il primo sabato del mese, verso le 9:00, un solo avviso per tutte le auto: pressione delle gomme, livello dell'olio, liquido lavavetri e liquido refrigerante."
            checked={monthlyCheck}
            onToggle={toggleMonthlyCheck}
          />
        ) : null}
        {monthlyCheck && permission !== 'concesso' ? (
          <AppText variant="caption" color={palette.warning}>
            Per ricevere l&apos;avviso servono le notifiche attive (vedi sopra).
          </AppText>
        ) : null}
      </Card>

      <Card style={{ gap: SPACING.sm }}>
        <AppText variant="subtitle">Il tuo anno</AppText>
        {yearRecap !== null ? (
          <SwitchRow
            label="Avvisami quando il mio anno è pronto"
            subtitle="Il 31 dicembre, verso le 9:00, un avviso con il riepilogo dell'anno: km, spese, rifornimenti. Lo trovi sempre anche nella scheda Costi."
            checked={yearRecap}
            onToggle={toggleYearRecap}
          />
        ) : null}
      </Card>

      <Button label="Invia notifica di prova" icon="send" variant="secondary" onPress={sendTest} />

      <Card style={{ gap: SPACING.sm }}>
        <AppText variant="subtitle">Se le notifiche non arrivano</AppText>
        <AppText>
          Risparmio batteria: in Impostazioni → Batteria → Limiti di utilizzo in background, {label} non deve essere tra le
          app «in sospensione» o «in sospensione profonda». Puoi aggiungerla alle app «mai in
          sospensione».
        </AppText>
        <AppText>
          Arresto forzato: se fermi l&apos;app da Impostazioni → App → {label} → Arresta, Android elimina gli avvisi
          programmati. Tornano appena riapri {label}.
        </AppText>
        <AppText variant="caption">Dopo il riavvio del telefono gli avvisi restano: non serve aprire l&apos;app.</AppText>
        {permission !== 'negato' ? (
          <Button label="Apri impostazioni di sistema" icon="settings" variant="ghost" onPress={() => Linking.openSettings()} />
        ) : null}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  rulesHeader: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, minHeight: 44 },
  bullet: { flexDirection: 'row', gap: SPACING.sm },
  flex: { flex: 1 },
});
