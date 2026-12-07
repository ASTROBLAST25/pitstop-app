/**
 * Foto a schermo intero con lo zoom (SPEC.md §4.1 fase 2, S4):
 * - due dita per ingrandire (fino a 5 volte);
 * - con la foto ingrandita, un dito per spostarla;
 * - doppio tocco per ingrandire o tornare alla dimensione normale.
 *
 * I valori animati si leggono e scrivono con get()/set(), come richiesto con il React Compiler.
 */
import { Image } from 'expo-image';
import { StyleSheet, type LayoutChangeEvent } from 'react-native';
import {
  GestureDetector,
  usePanGesture,
  usePinchGesture,
  useSimultaneousGestures,
  useTapGesture,
} from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

const MIN_SCALE = 1;
const MAX_SCALE = 5;
const DOUBLE_TAP_SCALE = 2.5;

export function ZoomableImage({ uri, accessibilityLabel }: { uri: string; accessibilityLabel: string }) {
  const scale = useSharedValue(1);
  const savedScale = useSharedValue(1);
  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);
  const savedX = useSharedValue(0);
  const savedY = useSharedValue(0);
  const boxWidth = useSharedValue(0);
  const boxHeight = useSharedValue(0);

  const pinch = usePinchGesture({
    onUpdate: (event) => {
      'worklet';
      scale.set(Math.min(MAX_SCALE, Math.max(MIN_SCALE, savedScale.get() * event.scale)));
    },
    onDeactivate: () => {
      'worklet';
      savedScale.set(scale.get());
      if (scale.get() <= MIN_SCALE) {
        translateX.set(withTiming(0));
        translateY.set(withTiming(0));
        savedX.set(0);
        savedY.set(0);
      }
    },
  });

  const pan = usePanGesture({
    onUpdate: (event) => {
      'worklet';
      const s = scale.get();
      if (s <= MIN_SCALE) return;
      // Non si sposta la foto oltre i suoi bordi.
      const maxX = (boxWidth.get() * (s - 1)) / 2;
      const maxY = (boxHeight.get() * (s - 1)) / 2;
      translateX.set(Math.min(maxX, Math.max(-maxX, savedX.get() + event.translationX)));
      translateY.set(Math.min(maxY, Math.max(-maxY, savedY.get() + event.translationY)));
    },
    onDeactivate: () => {
      'worklet';
      savedX.set(translateX.get());
      savedY.set(translateY.get());
    },
  });

  const doubleTap = useTapGesture({
    numberOfTaps: 2,
    onActivate: () => {
      'worklet';
      const target = scale.get() > MIN_SCALE ? MIN_SCALE : DOUBLE_TAP_SCALE;
      scale.set(withTiming(target));
      savedScale.set(target);
      translateX.set(withTiming(0));
      translateY.set(withTiming(0));
      savedX.set(0);
      savedY.set(0);
    },
  });

  const gesture = useSimultaneousGestures(pinch, pan, doubleTap);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.get() }, { translateY: translateY.get() }, { scale: scale.get() }],
  }));

  const onLayout = (event: LayoutChangeEvent) => {
    boxWidth.set(event.nativeEvent.layout.width);
    boxHeight.set(event.nativeEvent.layout.height);
  };

  return (
    <GestureDetector gesture={gesture}>
      <Animated.View style={[styles.fill, animatedStyle]} onLayout={onLayout}>
        <Image
          source={{ uri }}
          style={styles.fill}
          contentFit="contain"
          accessibilityLabel={accessibilityLabel}
          transition={150}
        />
      </Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
