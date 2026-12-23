/**
 * "Invia un feedback" (v1.3, SPEC.md P61), da Impostazioni → Informazioni.
 * Si sceglie "Problema" o "Idea", si scrive il messaggio e, se si vuole, si aggiunge uno screenshot
 * dalla galleria. "Invia" apre l'app di posta con tutto pronto: indirizzo di PitStop, oggetto, testo con
 * versione dell'app, modello del telefono e versione di Android, screenshot in allegato. L'invio vero
 * si fa dalla posta. Nessun dato delle auto.
 * v1.4 (P65): se ci sono errori registrati, la spunta «Allega gli errori registrati (N)» aggiunge
 * il file errori-pitstop.txt.
 * Se si esce dopo aver scritto o scelto qualcosa, e prima di aver aperto la posta, chiede
 * "Uscire senza inviare?" (Resta / Esci).
 * Tornati dalla posta, la pagina si chiude da sola (14/12/2026): Android non dice se il messaggio è
 * partito o è stato annullato, ma chi ha premuto «Invia» ha finito qui. Se si torna subito (scelta
 * dell'app di posta chiusa senza aprirla) resta aperta con il testo (15/12/2026).
 */
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import { Image } from 'expo-image';
import * as MailComposer from 'expo-mail-composer';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { notify, toast } from '@/components/confirm';
import { allowExit, useUnsavedGuard } from '@/components/unsaved';
import { AppText, Button, Card, CheckRow, ChoiceField, Screen, TextField } from '@/components/ui';
import {
  FEEDBACK_EMAIL,
  FEEDBACK_KINDS,
  FEEDBACK_MAX_LENGTH,
  closeAfterMail,
  feedbackBody,
  feedbackSubject,
  phoneModelText,
  validateFeedback,
  type FeedbackDevice,
  type FeedbackErrors,
  type FeedbackKind,
} from '@/domain/feedback';
import { readErrors, writeErrorReport } from '@/storage/error-log';
import { pickFromGallery } from '@/storage/pick-photos';
import { RADIUS, SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

function deviceInfo(): FeedbackDevice {
  return {
    appVersion: Constants.expoConfig?.version ?? '—',
    phoneModel: phoneModelText(Device.brand, Device.modelName),
    androidVersion: Device.osVersion,
  };
}

export default function FeedbackScreen() {
  const palette = usePalette();
  const [kind, setKind] = useState<FeedbackKind | null>(null);
  const [text, setText] = useState('');
  const [screenshot, setScreenshot] = useState<string | null>(null);
  const [errors, setErrors] = useState<FeedbackErrors>({});
  const [busy, setBusy] = useState(false);
  // Errori registrati sul telefono (letti una volta all'apertura) e spunta per allegarli.
  const [errorCount] = useState(() => readErrors().length);
  const [attachErrors, setAttachErrors] = useState(false);
  /** Il messaggio così com'era quando si è aperta la posta: uscire dopo non chiede niente. */
  const [handedOff, setHandedOff] = useState<string | null>(null);
  const device = deviceInfo();
  const snapshot = `${kind ?? ''}|${text.trim()}|${screenshot ?? ''}`;
  const touched = kind !== null || text.trim() !== '' || screenshot !== null;
  useUnsavedGuard(touched && snapshot !== handedOff, {
    title: 'Uscire senza inviare?',
    message: 'Il messaggio che hai scritto si perde.',
  });

  const addScreenshot = async () => {
    const [uri] = await pickFromGallery(1);
    if (uri) setScreenshot(uri);
  };

  const send = async () => {
    const found = validateFeedback(kind, text);
    setErrors(found);
    if (found.kind || found.text || !kind) return;
    if (FEEDBACK_EMAIL === '') {
      notify('Indirizzo non ancora pronto', "L'indirizzo che riceve i messaggi non è ancora impostato. Riprova con la prossima versione di PitStop.", 'warning');
      return;
    }
    setBusy(true);
    try {
      if (!(await MailComposer.isAvailableAsync())) {
        notify('Nessuna app di posta', `Sul telefono non c'è un'app di posta. Puoi scrivere a ${FEEDBACK_EMAIL} da un altro dispositivo.`);
        return;
      }
      const withErrors = attachErrors && errorCount > 0;
      const attachments = [...(screenshot ? [screenshot] : []), ...(withErrors ? [writeErrorReport()] : [])];
      const openedAt = Date.now();
      await MailComposer.composeAsync({
        recipients: [FEEDBACK_EMAIL],
        subject: feedbackSubject(kind, device.appVersion),
        body: feedbackBody(text, device, screenshot !== null, withErrors ? errorCount : 0),
        attachments,
      });
      if (!closeAfterMail(Date.now() - openedAt)) {
        toast('Il testo è ancora qui: tocca di nuovo «Invia»');
        return;
      }
      setHandedOff(snapshot);
      toast("Se l'hai inviato, arriverà a chi fa PitStop.");
      allowExit();
      if (router.canGoBack()) router.back();
      else router.replace('/');
    } catch {
      notify('Posta non aperta', `Non sono riuscito ad aprire la posta. Puoi scrivere a ${FEEDBACK_EMAIL}.`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <AppText color={palette.textSecondary}>
        Hai trovato un problema o hai un&apos;idea per migliorare PitStop? Scrivilo qui: si apre la tua app di posta con
        il messaggio pronto, e lo invii da lì.
      </AppText>

      <ChoiceField
        label="Di cosa si tratta"
        options={FEEDBACK_KINDS}
        value={kind}
        onChange={(value) => {
          setKind(value);
          setErrors((e) => ({ ...e, kind: undefined }));
        }}
        error={errors.kind}
        required
      />

      <TextField
        label="Messaggio"
        value={text}
        onChangeText={(value) => {
          setText(value);
          if (errors.text) setErrors((e) => ({ ...e, text: undefined }));
        }}
        placeholder={kind === 'idea' ? 'Per esempio: mi piacerebbe vedere…' : 'Per esempio: quando tocco…, succede…'}
        multiline
        maxLength={FEEDBACK_MAX_LENGTH}
        error={errors.text}
        required
      />

      <View style={styles.screenshot}>
        <AppText variant="label">Screenshot (se vuoi)</AppText>
        {screenshot ? (
          <View style={styles.preview}>
            <Image
              source={{ uri: screenshot }}
              style={[styles.thumb, { borderColor: palette.border }]}
              contentFit="cover"
              accessibilityLabel="Screenshot scelto"
            />
            <View style={styles.flex}>
              <AppText variant="caption">Va in allegato all&apos;email.</AppText>
              <Button label="Cambia" icon="image" variant="secondary" onPress={addScreenshot} />
              <Button label="Togli" icon="close" variant="ghost" onPress={() => setScreenshot(null)} />
            </View>
          </View>
        ) : (
          <Button label="Aggiungi uno screenshot" icon="add_photo_alternate" variant="secondary" onPress={addScreenshot} />
        )}
      </View>

      {errorCount > 0 ? (
        <CheckRow
          label={`Allega gli errori registrati (${errorCount})`}
          subtitle="Aiutano a capire cosa è andato storto. Li vedi prima in Impostazioni → Informazioni → Errori registrati."
          checked={attachErrors}
          onToggle={() => setAttachErrors((on) => !on)}
        />
      ) : null}

      <Card style={styles.info}>
        <AppText variant="label">Insieme al messaggio</AppText>
        <AppText variant="caption">
          {`Versione di PitStop ${device.appVersion} · ${device.phoneModel ?? 'telefono non indicato'} · Android ${device.androidVersion ?? '—'}. Nessun dato delle tue auto.`}
        </AppText>
      </Card>

      <Button label="Invia" icon="send" onPress={send} disabled={busy} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  screenshot: { gap: SPACING.sm },
  preview: { flexDirection: 'row', gap: SPACING.md, alignItems: 'flex-start' },
  thumb: { width: 96, height: 192, borderRadius: RADIUS.md, borderWidth: StyleSheet.hairlineWidth },
  flex: { flex: 1, gap: SPACING.sm },
  info: { gap: SPACING.xs },
});
