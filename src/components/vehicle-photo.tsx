/**
 * Foto dell'auto (v1.4, SPEC.md P62).
 *
 * - VehicleAvatar: il cerchio con la foto; se non c'è, l'icona come prima.
 * - VehiclePhotoCard: il riquadro "Foto dell'auto" con Scatta foto / Dalla galleria / Togli.
 *   La foto si salva subito (non aspetta "Salva" del modulo), con un messaggio di conferma.
 */
import { Image } from 'expo-image';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useDb } from '@/db/provider';
import { getVehicle } from '@/db/vehicles';
import { useAppState } from '@/state/app-state';
import { pickFromGallery, takePhoto } from '@/storage/pick-photos';
import { removeVehiclePhoto, saveVehiclePhoto, vehiclePhotoUri } from '@/storage/vehicle-photo';
import { SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

import { confirm, notify, toast } from './confirm';
import { AppText, Button, Card, Icon, type IconName } from './ui';

export function VehicleAvatar({
  photoFile,
  size = 40,
  icon = 'directions_car',
}: {
  photoFile: string | null;
  size?: number;
  icon?: IconName;
}) {
  const palette = usePalette();
  const uri = vehiclePhotoUri(photoFile);
  const round = { width: size, height: size, borderRadius: size / 2 };
  if (uri) {
    return <Image source={{ uri }} style={[round, { backgroundColor: palette.surfaceAlt }]} contentFit="cover" accessibilityIgnoresInvertColors />;
  }
  return (
    <View style={[round, styles.center, { backgroundColor: palette.surfaceAlt }]}>
      <Icon name={icon} size={Math.round(size * 0.55)} color={palette.primary} />
    </View>
  );
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function VehiclePhotoCard({ vehicleId, photoFile }: { vehicleId: string; photoFile: string | null }) {
  const db = useDb();
  const palette = usePalette();
  const { refresh } = useAppState();
  const [current, setCurrent] = useState(photoFile);
  const [busy, setBusy] = useState(false);
  const hasPhoto = vehiclePhotoUri(current) !== null;

  const choose = async (source: 'camera' | 'gallery') => {
    if (busy) return;
    try {
      const uri = source === 'camera' ? await takePhoto({ square: true }) : ((await pickFromGallery(1, { square: true }))[0] ?? null);
      if (!uri) return;
      setBusy(true);
      await saveVehiclePhoto(db, vehicleId, uri);
      setCurrent((await getVehicle(db, vehicleId))?.photoFile ?? null);
      await refresh();
      toast('Foto salvata');
    } catch (error) {
      notify('Foto non salvata', `Non sono riuscito a salvare la foto. Se la memoria del telefono è piena, libera spazio e riprova.\n\n(${errorText(error)})`);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (busy) return;
    const ok = await confirm('Togliere la foto?', "Al posto della foto tornerà l'icona dell'auto.", { confirmLabel: 'Togli', destructive: true });
    if (!ok) return;
    try {
      setBusy(true);
      await removeVehiclePhoto(db, vehicleId);
      setCurrent(null);
      await refresh();
      toast('Foto tolta');
    } catch (error) {
      notify('Foto non tolta', errorText(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card style={{ gap: SPACING.md }}>
      <View style={styles.head}>
        <VehicleAvatar photoFile={current} size={72} />
        <View style={styles.flex}>
          <AppText variant="subtitle">Foto dell&apos;auto</AppText>
          <AppText variant="caption" color={palette.textSecondary}>
            {busy ? 'Preparo la foto…' : hasPhoto ? 'Si vede nella Home, nel widget e nel report.' : "Facoltativa: al posto dell'icona dell'auto."}
          </AppText>
        </View>
      </View>
      <View style={styles.buttons}>
        <View style={styles.flex}>
          <Button label="Scatta foto" icon="photo_camera" variant="secondary" onPress={() => choose('camera')} disabled={busy} />
        </View>
        <View style={styles.flex}>
          <Button label="Dalla galleria" icon="photo_library" variant="secondary" onPress={() => choose('gallery')} disabled={busy} />
        </View>
      </View>
      {hasPhoto ? <Button label="Togli la foto" icon="delete" variant="ghost" onPress={remove} disabled={busy} /> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
  head: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  buttons: { flexDirection: 'row', gap: SPACING.sm },
  flex: { flex: 1 },
});
