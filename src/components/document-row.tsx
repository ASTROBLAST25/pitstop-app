/**
 * Una riga di un file allegato a un intervento (v1.5, SPEC.md P74): icona (PDF o immagine), nome e
 * grandezza. Toccandola si apre il file; con onRemove c'è il pulsante per toglierlo.
 * Se il file non c'è più sul disco lo dice (come "foto non disponibile").
 */
import { Pressable, StyleSheet, View } from 'react-native';

import { formatFileSize, type DocumentKind } from '@/domain/documents';
import { RADIUS, SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

import { AppText, Icon } from './ui';

export function DocumentRow({
  name,
  kind,
  sizeBytes,
  missing = false,
  onPress,
  onRemove,
}: {
  name: string;
  kind: DocumentKind;
  sizeBytes: number;
  missing?: boolean;
  onPress?: () => void;
  onRemove?: () => void;
}) {
  const palette = usePalette();
  const detail = missing ? 'File non disponibile' : `${kind === 'pdf' ? 'PDF' : 'Immagine'} · ${formatFileSize(sizeBytes)}`;
  return (
    <View style={[styles.row, { backgroundColor: palette.surfaceAlt, borderColor: palette.border }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${name}, ${detail}`}
        accessibilityHint={onPress && !missing ? 'Tocca per aprire' : undefined}
        disabled={!onPress || missing}
        onPress={onPress}
        android_ripple={{ color: palette.border }}
        style={styles.main}>
        <Icon name={missing ? 'draft' : kind === 'pdf' ? 'picture_as_pdf' : 'image'} color={missing ? palette.muted : palette.primary} />
        <View style={styles.text}>
          <AppText numberOfLines={1}>
            {name}
          </AppText>
          <AppText variant="caption">{detail}</AppText>
        </View>
      </Pressable>
      {onRemove ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Togli ${name}`}
          onPress={onRemove}
          hitSlop={8}
          style={styles.remove}>
          <Icon name="close" color={palette.danger} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 56,
    borderRadius: RADIUS.sm,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: SPACING.md, paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm },
  text: { flex: 1, gap: 2 },
  remove: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
});
