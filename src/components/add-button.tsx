/**
 * Pulsante tondo «+» delle schede Interventi, Scadenze e Rifornimenti. Scorrendo in giù si nasconde,
 * così non copre gli importi; torna scorrendo in su, in cima e in fondo all'elenco, dove sotto c'è
 * lo spazio per lui (scelta dell'utente del 22/12/2026).
 */
import { router, type Href } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';

import { nextAddButtonHidden } from '@/domain/add-button';
import { SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

import { TourTarget } from './tour-target';
import { Icon } from './ui';

/** Spazio da lasciare in fondo all'elenco, perché l'ultima riga non resti sotto il pulsante. */
export const ADD_BUTTON_SPACE = 96;

/** `listProps` va all'elenco che scorre, `hidden` al pulsante. Con un'altra auto il pulsante torna visibile. */
export function useAddButton(vehicleId: string | null) {
  const [hidden, setHidden] = useState(false);
  const [lastVehicle, setLastVehicle] = useState(vehicleId);
  if (lastVehicle !== vehicleId) {
    setLastVehicle(vehicleId);
    setHidden(false);
  }
  const lastOffset = useRef(0);
  const visibleHeight = useRef(0);
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
    visibleHeight.current = layoutMeasurement.height;
    const next = nextAddButtonHidden({
      previous: lastOffset.current,
      offset: contentOffset.y,
      end: contentSize.height - layoutMeasurement.height,
    });
    if (next === null) return;
    lastOffset.current = contentOffset.y;
    setHidden(next);
  };
  // Elenco accorciato (filtro, anno chiuso, altra auto): se non scorre più, il pulsante torna. Solo in
  // quel caso: l'altezza cambia anche mentre si scorre, quando l'elenco disegna altre righe.
  const onContentSizeChange = (_width: number, height: number) => {
    if (height <= visibleHeight.current) setHidden(false);
  };
  // L'ultimo onScroll può andare perso: si guarda anche dove lo scorrimento si ferma (fondo dell'elenco).
  return {
    hidden,
    listProps: { onScroll, onScrollEndDrag: onScroll, onMomentumScrollEnd: onScroll, onContentSizeChange, scrollEventThrottle: 32 },
  };
}

export function AddButton({ label, href, hidden }: { label: string; href: Href; hidden: boolean }) {
  const palette = usePalette();
  const [shown] = useState(() => new Animated.Value(1));
  useEffect(() => {
    Animated.timing(shown, { toValue: hidden ? 0 : 1, duration: 160, useNativeDriver: true }).start();
  }, [shown, hidden]);
  return (
    <Animated.View
      pointerEvents={hidden ? 'none' : 'box-none'}
      style={[
        styles.position,
        { opacity: shown, transform: [{ translateY: shown.interpolate({ inputRange: [0, 1], outputRange: [SPACING.xxl, 0] }) }] },
      ]}>
      <TourTarget name="aggiungi">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={label}
          onPress={() => router.push(href)}
          style={({ pressed }) => [styles.button, { backgroundColor: palette.primary, opacity: pressed ? 0.85 : 1 }]}>
          <Icon name="add" size={30} color={palette.onPrimary} />
        </Pressable>
      </TourTarget>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  position: { position: 'absolute', right: SPACING.xl, bottom: SPACING.xl },
  button: { width: 60, height: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center', elevation: 4 },
});
