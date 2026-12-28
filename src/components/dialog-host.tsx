/**
 * Disegna le finestre e l'avviso piccolo chiesti da components/confirm.ts (v1.1, SPEC.md §6.3).
 *
 * Finestra: riquadro molto arrotondato al centro, sopra uno sfondo scurito; in alto un'icona
 * in un cerchio colorato (cestino rosso per eliminare, avviso rosso per gli errori, giallo per
 * "controlla", spunta verde per "fatto"), poi titolo, testo e i pulsanti a pillola in basso a
 * destra. Compare con una breve animazione; toccare fuori o "Indietro" vale come Annulla (o OK).
 * Per le eliminazioni più pesanti (l'auto) la conferma resta grigia qualche secondo (P110).
 *
 * Avviso piccolo: una striscia in basso con la spunta verde, sopra la barra delle schede; sparisce
 * da sola dopo 3,5 secondi o toccandola. Con «Annulla» ha un pulsante e una linea che si accorcia
 * per gli 8 secondi a disposizione (P110).
 *
 * App bloccata (impronta): niente finestre né avvisi sopra la schermata di blocco; le domande aperte
 * si chiudono come «Annulla», i messaggi con il solo "OK" aspettano lo sblocco.
 */
import { useEffect, useState, useSyncExternalStore } from 'react';
import { Animated, Easing, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useLock } from '@/security/lock';
import { RADIUS, SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

import {
  answerDialog,
  cancelConfirmations,
  dismissToast,
  undoFromToast,
  getDialogState,
  subscribeDialogs,
  type DialogRequest,
  type DialogTone,
  type ToastRequest,
} from './confirm';
import { AppText, Icon } from './ui';

const TOAST_MS = 3500;
/** Con «Annulla» c'è più tempo (P110). */
const UNDO_TOAST_MS = 8000;

export function DialogHost() {
  const state = useSyncExternalStore(subscribeDialogs, getDialogState, getDialogState);
  const { locked } = useLock();
  const current = locked ? null : (state.dialogs[0] ?? null);
  useEffect(() => {
    if (locked) cancelConfirmations();
  }, [locked]);
  return (
    <>
      <Modal
        visible={current !== null}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => {
          if (current) answerDialog(current.id, false);
        }}>
        {current ? <Dialog key={current.id} request={current} /> : null}
      </Modal>
      {state.toast && !locked ? <Toast key={state.toast.id} toast={state.toast} /> : null}
    </>
  );
}

function useToneColor(tone: DialogTone): string {
  const palette = usePalette();
  switch (tone) {
    case 'danger':
    case 'error':
      return palette.danger;
    case 'warning':
      return palette.warning;
    case 'success':
      return palette.success;
    default:
      return palette.primary;
  }
}

/** Il colore con un po' di trasparenza (#RRGGBB → #RRGGBBAA), per il cerchio dell'icona. */
function soft(color: string): string {
  return /^#[0-9a-f]{6}$/i.test(color) ? `${color}2E` : color;
}

function Dialog({ request }: { request: DialogRequest }) {
  const palette = usePalette();
  const toneColor = useToneColor(request.tone);
  const [appear] = useState(() => new Animated.Value(0));

  useEffect(() => {
    Animated.spring(appear, { toValue: 1, useNativeDriver: true, speed: 18, bounciness: 6 }).start();
  }, [appear]);

  const answer = (confirmed: boolean) => answerDialog(request.id, confirmed);
  // Conto alla rovescia prima di poter confermare: dà il tempo di pensarci.
  const [wait, setWait] = useState(request.waitSeconds ?? 0);
  const waiting = wait > 0;
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => setWait((seconds) => seconds - 1), 1000);
    return () => clearInterval(timer);
  }, [waiting]);
  const isMessage = request.confirmLabel === null;
  const confirmColor = request.destructive ? palette.danger : palette.primary;
  const confirmText = request.destructive ? palette.onDanger : palette.onPrimary;

  return (
    <Pressable accessibilityLabel="Chiudi" style={styles.backdrop} onPress={() => answer(false)}>
      <Animated.View
        style={[
          styles.dialogWrap,
          { opacity: appear, transform: [{ scale: appear.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1] }) }] },
        ]}>
        {/* Toccare dentro il riquadro non lo chiude. */}
        <Pressable
          accessibilityViewIsModal
          onPress={() => undefined}
          style={[styles.dialog, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <View style={[styles.iconCircle, { backgroundColor: soft(toneColor) }]}>
            <Icon name={request.icon} size={30} color={toneColor} />
          </View>
          <View accessibilityRole="header">
            <AppText variant="subtitle" style={styles.title}>
              {request.title}
            </AppText>
          </View>
          <ScrollView style={styles.messageScroll} contentContainerStyle={styles.messageContent}>
            <AppText color={palette.textSecondary} style={styles.message}>
              {request.message}
            </AppText>
          </ScrollView>
          <View style={styles.buttons}>
            {isMessage ? (
              <PillButton label="OK" color={palette.primary} textColor={palette.onPrimary} filled onPress={() => answer(true)} />
            ) : request.preferCancel ? (
              <>
                <PillButton label={request.confirmLabel as string} color={palette.primary} textColor={palette.primary} onPress={() => answer(true)} />
                <PillButton
                  label={request.cancelLabel ?? 'Annulla'}
                  color={palette.primary}
                  textColor={palette.onPrimary}
                  filled
                  onPress={() => answer(false)}
                />
              </>
            ) : (
              <>
                <PillButton label={request.cancelLabel ?? 'Annulla'} color={palette.primary} textColor={palette.primary} onPress={() => answer(false)} />
                <PillButton
                  label={waiting ? `${request.confirmLabel} (${wait})` : (request.confirmLabel as string)}
                  color={waiting ? palette.surfaceAlt : confirmColor}
                  textColor={waiting ? palette.textSecondary : confirmText}
                  filled
                  disabled={waiting}
                  // Largo fin da subito come con il numero: quando sparisce, i pulsanti non si spostano.
                  sizer={request.waitSeconds === undefined ? undefined : `${request.confirmLabel} (${request.waitSeconds})`}
                  onPress={() => answer(true)}
                />
              </>
            )}
          </View>
        </Pressable>
      </Animated.View>
    </Pressable>
  );
}

function PillButton({
  label,
  color,
  textColor,
  filled = false,
  disabled = false,
  sizer,
  onPress,
}: {
  label: string;
  color: string;
  textColor: string;
  filled?: boolean;
  disabled?: boolean;
  /** Testo invisibile che fissa la larghezza del pulsante, a qualsiasi grandezza delle scritte. */
  sizer?: string;
  onPress: () => void;
}) {
  const palette = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      android_ripple={{ color: palette.surfaceAlt, borderless: false }}
      style={({ pressed }) => [
        styles.pill,
        { backgroundColor: filled ? color : 'transparent', opacity: pressed ? 0.85 : 1 },
      ]}>
      {sizer ? <Text style={[styles.pillLabel, styles.sizer]}>{sizer}</Text> : null}
      <Text style={[styles.pillLabel, { color: textColor }]}>{label}</Text>
    </Pressable>
  );
}

function Toast({ toast }: { toast: ToastRequest }) {
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const [appear] = useState(() => new Animated.Value(0));
  const [timeLeft] = useState(() => new Animated.Value(1));
  const hasUndo = toast.undo !== undefined;

  useEffect(() => {
    if (!hasUndo) return;
    Animated.timing(timeLeft, { toValue: 0, duration: UNDO_TOAST_MS, easing: Easing.linear, useNativeDriver: true }).start();
  }, [timeLeft, hasUndo]);

  useEffect(() => {
    Animated.timing(appear, { toValue: 1, duration: 200, useNativeDriver: true }).start();
    const timer = setTimeout(() => {
      Animated.timing(appear, { toValue: 0, duration: 200, useNativeDriver: true }).start(() => dismissToast(toast.id));
    }, toast.undo ? UNDO_TOAST_MS : TOAST_MS);
    return () => clearTimeout(timer);
  }, [appear, toast.id, toast.undo]);

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[
        styles.toastWrap,
        {
          // Con «Annulla» più in alto: sta 8 secondi e non deve coprire il pulsante «+» degli elenchi.
          bottom: insets.bottom + (toast.undo ? 144 : 88),
          opacity: appear,
          transform: [{ translateY: appear.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) }],
        },
      ]}>
      <Pressable
        // Con «Annulla» il riquadro non raggruppa i figli: TalkBack deve arrivare al pulsante.
        accessible={!toast.undo}
        accessibilityRole="alert"
        accessibilityLiveRegion="polite"
        onPress={toast.undo ? undefined : () => dismissToast(toast.id)}
        style={[styles.toast, { backgroundColor: palette.text }, toast.undo && styles.undoToast]}>
        <Icon name="check_circle" size={22} color={palette.success} />
        <AppText style={styles.toastText} color={palette.background}>
          {toast.message}
        </AppText>
        {toast.undo ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => undoFromToast(toast.id)}
            style={({ pressed }) => [styles.pill, { backgroundColor: palette.primary, opacity: pressed ? 0.85 : 1 }]}>
            <Text style={[styles.pillLabel, styles.undoLabel, { color: palette.onPrimary }]}>Annulla</Text>
          </Pressable>
        ) : null}
        {toast.undo ? (
          <Animated.View
            importantForAccessibility="no-hide-descendants"
            style={[styles.timeBar, { backgroundColor: palette.primary, transform: [{ scaleX: timeLeft }] }]}
          />
        ) : null}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: SPACING.xl,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
  },
  dialogWrap: { width: '100%', maxWidth: 420 },
  dialog: {
    borderRadius: 28,
    borderWidth: StyleSheet.hairlineWidth,
    padding: SPACING.xl,
    paddingBottom: SPACING.lg,
    alignItems: 'center',
    gap: SPACING.md,
    elevation: 12,
  },
  iconCircle: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
  title: { textAlign: 'center' },
  messageScroll: { maxHeight: 360, alignSelf: 'stretch' },
  messageContent: { flexGrow: 0 },
  message: { textAlign: 'center' },
  buttons: { alignSelf: 'stretch', flexDirection: 'row', justifyContent: 'flex-end', flexWrap: 'wrap', gap: SPACING.sm, marginTop: SPACING.xs },
  pill: {
    minHeight: 44,
    borderRadius: RADIUS.pill,
    paddingHorizontal: SPACING.lg,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  sizer: { height: 0, opacity: 0 },
  pillLabel: { fontSize: 16, fontWeight: '600' },
  toastWrap: { position: 'absolute', left: SPACING.lg, right: SPACING.lg, alignItems: 'center' },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    borderRadius: RADIUS.pill,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
    elevation: 8,
    maxWidth: '100%',
  },
  toastText: { flexShrink: 1 },
  // Angoli meno tondi: la linea del tempo sta dritta sul bordo in basso.
  undoToast: { borderRadius: RADIUS.md, overflow: 'hidden', paddingVertical: SPACING.sm, paddingRight: SPACING.sm },
  undoLabel: { textTransform: 'uppercase' },
  timeBar: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 4, transformOrigin: 'left' },
});
