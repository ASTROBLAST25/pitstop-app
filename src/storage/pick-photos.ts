/**
 * Scelta delle foto: fotocamera o galleria (SPEC.md §8).
 *
 * - Fotocamera: il permesso si chiede al primo tocco su "Scatta foto". Se viene negato si
 *   suggerisce la galleria; se è negato in modo definitivo si propone di aprire le impostazioni.
 * - Galleria: si usa il selettore foto di sistema di Android, che non richiede permessi.
 * Le foto si prendono a qualità piena: la compressione la fa photos.ts, una volta sola.
 * Con `square` (foto dell'auto, P62) Android propone il ritaglio quadrato.
 */
import * as ImagePicker from 'expo-image-picker';
import { Linking } from 'react-native';

import { confirm, notify } from '@/components/confirm';

/** Scatta una foto. Restituisce l'indirizzo del file, oppure null se annullato o non consentito. */
export async function takePhoto(options: { square?: boolean } = {}): Promise<string | null> {
  let permission = await ImagePicker.getCameraPermissionsAsync();
  if (!permission.granted && permission.canAskAgain) {
    permission = await ImagePicker.requestCameraPermissionsAsync();
  }
  if (!permission.granted) {
    if (permission.canAskAgain) {
      notify('Fotocamera non consentita', 'Senza fotocamera puoi aggiungere la foto dalla galleria.');
    } else {
      const open = await confirm(
        'Fotocamera non consentita',
        'Per scattare foto consenti la fotocamera nelle impostazioni del telefono. Intanto puoi aggiungere la foto dalla galleria.',
        { confirmLabel: 'Apri impostazioni' },
      );
      if (open) await Linking.openSettings();
    }
    return null;
  }

  const result = await ImagePicker.launchCameraAsync({
    mediaTypes: ['images'],
    quality: 1,
    ...(options.square ? { allowsEditing: true, aspect: [1, 1] as [number, number] } : {}),
  });
  if (result.canceled || result.assets.length === 0) return null;
  return result.assets[0].uri;
}

/** Sceglie fino a `limit` foto dalla galleria. Restituisce gli indirizzi dei file (vuoto se annullato). */
export async function pickFromGallery(limit: number, options: { square?: boolean } = {}): Promise<string[]> {
  if (limit <= 0) return [];
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsMultipleSelection: limit > 1,
    selectionLimit: limit,
    quality: 1,
    ...(options.square && limit === 1 ? { allowsEditing: true, aspect: [1, 1] as [number, number] } : {}),
  });
  if (result.canceled) return [];
  return result.assets.slice(0, limit).map((asset) => asset.uri);
}
