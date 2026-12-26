/**
 * Foto dell'auto (v1.4, SPEC.md P62).
 *
 * - VehicleAvatar: il cerchio con la foto; se non c'è, l'icona come prima.
 * - VehiclePhotoCard: il riquadro "Foto dell'auto" con Scatta foto / Dalla galleria / Togli, per
 *   un'auto che esiste già. La foto si salva subito, con un messaggio di conferma.
 * - NewVehiclePhotoCard: lo stesso riquadro in cima a «Nuovo veicolo» (P93). L'auto non c'è ancora:
 *   la foto scelta resta in attesa e la salva il modulo insieme all'auto.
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
  pendingUri = null,
  size = 40,
  icon = 'directions_car',
}: {
  photoFile: string | null;
  /** Foto scelta ma non ancora salvata. */
  pendingUri?: string | null;
  size?: number;
  icon?: IconName;
}) {
  const palette = usePalette();
  const uri = pendingUri ?? vehiclePhotoUri(photoFile);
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

type PhotoSource = 'camera' | 'gallery';

async function pickSquarePhoto(source: PhotoSource): Promise<string | null> {
  return source === 'camera' ? takePhoto({ square: true }) : ((await pickFromGallery(1, { square: true }))[0] ?? null);
}

/** La parte che si vede, uguale per l'auto salvata e per quella da creare. */
function PhotoBox({
  photoFile = null,
  pendingUri = null,
  hasPhoto,
  busy,
  disabled = busy,
  onChoose,
  onRemove,
}: {
  photoFile?: string | null;
  pendingUri?: string | null;
  hasPhoto: boolean;
  busy: boolean;
  disabled?: boolean;
  onChoose: (source: PhotoSource) => void;
  onRemove: () => void;
}) {
  const palette = usePalette();
  return (
    <Card style={{ gap: SPACING.md }}>
      <View style={styles.head}>
        <VehicleAvatar photoFile={photoFile} pendingUri={pendingUri} size={72} />
        <View style={styles.flex}>
          <AppText variant="subtitle">Foto dell&apos;auto</AppText>
          <AppText variant="caption" color={palette.textSecondary}>
            {busy ? 'Preparo la foto…' : hasPhoto ? 'Si vede nella Home, nel widget e nel report.' : "Facoltativa: al posto dell'icona dell'auto."}
          </AppText>
        </View>
      </View>
      <View style={styles.buttons}>
        <View style={styles.flex}>
          <Button label="Scatta foto" icon="photo_camera" variant="secondary" onPress={() => onChoose('camera')} disabled={disabled} />
        </View>
        <View style={styles.flex}>
          <Button label="Dalla galleria" icon="photo_library" variant="secondary" onPress={() => onChoose('gallery')} disabled={disabled} />
        </View>
      </View>
      {hasPhoto ? <Button label="Togli la foto" icon="delete" variant="ghost" onPress={onRemove} disabled={disabled} /> : null}
    </Card>
  );
}

export function NewVehiclePhotoCard({
  uri,
  onChange,
  disabled,
}: {
  uri: string | null;
  onChange: (uri: string | null) => void;
  disabled: boolean;
}) {
  const choose = async (source: PhotoSource) => {
    try {
      const picked = await pickSquarePhoto(source);
      if (picked) onChange(picked);
    } catch (error) {
      notify('Foto non aggiunta', `Non sono riuscito a prendere la foto. Riprova.\n\n(${errorText(error)})`);
    }
  };
  return (
    <PhotoBox pendingUri={uri} hasPhoto={uri !== null} busy={false} disabled={disabled} onChoose={choose} onRemove={() => onChange(null)} />
  );
}

export function VehiclePhotoCard({ vehicleId, photoFile }: { vehicleId: string; photoFile: string | null }) {
  const db = useDb();
  const { refresh } = useAppState();
  const [current, setCurrent] = useState(photoFile);
  const [busy, setBusy] = useState(false);
  const hasPhoto = vehiclePhotoUri(current) !== null;

  const choose = async (source: PhotoSource) => {
    if (busy) return;
    try {
      const uri = await pickSquarePhoto(source);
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

  return <PhotoBox photoFile={current} hasPhoto={hasPhoto} busy={busy} onChoose={choose} onRemove={remove} />;
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
  head: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  buttons: { flexDirection: 'row', gap: SPACING.sm },
  flex: { flex: 1 },
});
