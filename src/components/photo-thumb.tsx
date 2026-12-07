/**
 * Miniatura di una foto, con pulsante facoltativo per toglierla.
 * Se il file non c'è più sul disco mostra il segnaposto "foto non disponibile" (SPEC.md §11).
 */
import { Image } from 'expo-image';
import { Pressable, StyleSheet, View } from 'react-native';

import { RADIUS } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

import { AppText, Icon } from './ui';

export const THUMB_SIZE = 88;

export function PhotoThumb({
  uri,
  missing = false,
  onPress,
  onRemove,
  label,
}: {
  uri: string;
  missing?: boolean;
  onPress?: () => void;
  onRemove?: () => void;
  label: string;
}) {
  const palette = usePalette();
  return (
    <View style={styles.wrapper}>
      <Pressable
        accessibilityRole={onPress ? 'imagebutton' : 'image'}
        accessibilityLabel={missing ? `${label}: foto non disponibile` : label}
        disabled={!onPress}
        onPress={onPress}
        style={[styles.thumb, { backgroundColor: palette.surfaceAlt, borderColor: palette.border }]}>
        {missing ? (
          <View style={styles.missing}>
            <Icon name="broken_image" color={palette.muted} />
            <AppText variant="caption" style={styles.center}>
              Foto non disponibile
            </AppText>
          </View>
        ) : (
          <Image source={{ uri }} style={styles.image} contentFit="cover" transition={150} />
        )}
      </Pressable>
      {onRemove ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Togli ${label}`}
          onPress={onRemove}
          hitSlop={8}
          style={[styles.remove, { backgroundColor: palette.danger }]}>
          <Icon name="close" size={16} color={palette.onDanger} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { width: THUMB_SIZE, height: THUMB_SIZE },
  thumb: {
    width: THUMB_SIZE,
    height: THUMB_SIZE,
    borderRadius: RADIUS.sm,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  image: { width: '100%', height: '100%' },
  missing: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 4 },
  center: { textAlign: 'center' },
  remove: {
    position: 'absolute',
    top: -6,
    right: -6,
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
