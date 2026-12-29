/**
 * «Cambia icona» (P122, scelta dell'utente del 29/12/2026) nelle scadenze «Altro» e negli interventi con
 * «Altro lavoro»: l'icona accanto al nome, con la matitina, apre «Scegli l'icona» (piano/icona). Tornando
 * al modulo l'icona scelta si vede subito; si salva con «Salva».
 */
import { router } from 'expo-router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { newIconRequest, onIconChosen } from '@/state/icon-events';
import { isPlanIcon } from '@/theme/accents';
import { SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

import { Icon, type IconName } from './ui';
import { IconBubble } from './visuals';

export interface IconChoiceState {
  /** L'icona da mostrare. */
  shown: IconName;
  /** L'icona da salvare: null se è quella di partenza. */
  toStore: IconName | null;
  color: string;
  choose: () => void;
}

/**
 * Lo stato della scelta, da tenere nel modulo.
 * `saved`: l'icona già salvata. `start`: quella di partenza, che può cambiare mentre si compila il modulo
 * (il gruppo dell'intervento): la segue finché non se ne sceglie un'altra.
 */
export function useIconChoice({
  saved,
  start,
  color,
  owner,
  onPicked,
}: {
  saved: string | null;
  start: IconName;
  color: string;
  owner: 'scadenza' | 'intervento';
  /** Dopo una scelta (il modulo ha modifiche da salvare). */
  onPicked: () => void;
}): IconChoiceState {
  const [picked, setPicked] = useState<IconName | null>(() => (saved !== null && isPlanIcon(saved) ? saved : null));
  const [request] = useState(newIconRequest);
  // Quella di partenza quando si è aperta la pagina: riscegliendola si torna a «nessuna scelta».
  const openedWith = useRef<IconName>(start);
  const onPickedRef = useRef(onPicked);
  useEffect(() => {
    onPickedRef.current = onPicked;
  }, [onPicked]);
  useEffect(
    () =>
      onIconChosen(request, (icon) => {
        if (icon === openedWith.current) setPicked(null);
        else if (isPlanIcon(icon)) setPicked(icon);
        else return;
        onPickedRef.current();
      }),
    [request],
  );
  const shown = picked ?? start;
  return {
    shown,
    toStore: shown === start ? null : shown,
    color,
    choose: () => {
      openedWith.current = start;
      router.push({
        pathname: '/piano/icona',
        params: { richiesta: request, icona: shown, partenza: start, colore: color, per: owner },
      });
    },
  };
}

/**
 * L'icona con la matitina e, a destra, il campo del nome (children): come nel modulo dei lavori (P52) e in
 * quello dei gruppi. Toccando l'icona si apre «Scegli l'icona».
 */
export function IconChoice({ choice, children }: { choice: IconChoiceState; children: ReactNode }) {
  const palette = usePalette();
  return (
    <View style={styles.row}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Cambia l'icona"
        accessibilityHint="Apre la pagina con le icone"
        onPress={choice.choose}
        hitSlop={8}
        style={({ pressed }) => [styles.iconButton, { opacity: pressed ? 0.7 : 1 }]}>
        <IconBubble icon={choice.shown} color={choice.color} size={56} />
        <View style={[styles.editBadge, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <Icon name="edit" size={14} color={palette.primary} />
        </View>
      </Pressable>
      <View style={styles.field}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: SPACING.md },
  iconButton: { marginTop: 22 },
  editBadge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  field: { flex: 1 },
});
