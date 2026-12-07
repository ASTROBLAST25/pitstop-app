/**
 * Foto di un intervento a schermo intero, una alla volta, con lo zoom (SPEC.md §6.2, S4).
 * Si passa alla foto precedente o successiva con le frecce in basso.
 */
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText, Icon } from '@/components/ui';
import { ZoomableImage } from '@/components/zoomable-image';
import { useDb } from '@/db/provider';
import { listAttachments, type Attachment } from '@/db/services';
import { photoExists, photoUri } from '@/storage/photos';
import { SPACING } from '@/theme/colors';

const WHITE = '#FFFFFF';
const DIM = 'rgba(255,255,255,0.6)';

export default function PhotoViewerScreen() {
  const { recordId, index } = useLocalSearchParams<{ recordId: string; index?: string }>();
  const db = useDb();
  const [photos, setPhotos] = useState<Attachment[] | null>(null);
  const [current, setCurrent] = useState(() => Math.max(0, Number(index ?? 0) || 0));

  useEffect(() => {
    let active = true;
    listAttachments(db, recordId).then((list) => {
      if (active) setPhotos(list);
    });
    return () => {
      active = false;
    };
  }, [db, recordId]);

  const photo = photos && photos.length > 0 ? photos[Math.min(current, photos.length - 1)] : null;
  const total = photos?.length ?? 0;
  const position = Math.min(current, Math.max(0, total - 1));

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="light" />
      <View style={styles.topBar}>
        <Pressable accessibilityRole="button" accessibilityLabel="Chiudi" onPress={() => router.back()} hitSlop={12} style={styles.iconButton}>
          <Icon name="close" size={28} color={WHITE} />
        </Pressable>
        {total > 0 ? <AppText color={WHITE}>{`${position + 1} / ${total}`}</AppText> : null}
        <View style={styles.iconButton} />
      </View>

      <View style={styles.content}>
        {photo === null ? (
          photos !== null ? (
            <AppText color={WHITE}>Nessuna foto.</AppText>
          ) : null
        ) : photoExists(photo.fileName) ? (
          <ZoomableImage key={photo.id} uri={photoUri(photo.fileName)} accessibilityLabel={`Foto ${position + 1} di ${total}`} />
        ) : (
          <View style={styles.missing}>
            <Icon name="broken_image" size={56} color={DIM} />
            <AppText color={WHITE}>Foto non disponibile</AppText>
            <AppText variant="caption" color={DIM}>
              Il file non si trova più sul telefono.
            </AppText>
          </View>
        )}
      </View>

      <View style={styles.bottomBar}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Foto precedente"
          accessibilityState={{ disabled: position <= 0 }}
          disabled={position <= 0}
          onPress={() => setCurrent(position - 1)}
          hitSlop={12}
          style={[styles.iconButton, { opacity: position <= 0 ? 0.3 : 1 }]}>
          <Icon name="chevron_left" size={36} color={WHITE} />
        </Pressable>
        <AppText variant="caption" color={DIM}>
          Due dita per ingrandire · doppio tocco
        </AppText>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Foto successiva"
          accessibilityState={{ disabled: position >= total - 1 }}
          disabled={position >= total - 1}
          onPress={() => setCurrent(position + 1)}
          hitSlop={12}
          style={[styles.iconButton, { opacity: position >= total - 1 ? 0.3 : 1 }]}>
          <Icon name="chevron_right" size={36} color={WHITE} />
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000000' },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm,
  },
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm,
  },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  content: { flex: 1, overflow: 'hidden', alignItems: 'stretch', justifyContent: 'center' },
  missing: { alignItems: 'center', gap: SPACING.sm },
});
