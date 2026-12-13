/**
 * Foto dell'auto (v1.4, SPEC.md P62).
 *
 * - Si scatta o si sceglie dalla galleria con il ritaglio quadrato di Android.
 * - Qui si ritaglia comunque al centro un quadrato (alcuni telefoni ignorano il ritaglio) e la si
 *   riduce a 512 x 512 in JPEG, nella cartella allegati/ come le foto degli interventi: così va nel
 *   backup.
 * - La foto di prima si cancella solo dopo che il database è stato aggiornato; se il salvataggio
 *   fallisce si cancella la nuova.
 * - Per il report PDF serve come testo ("data:image/jpeg;base64,…").
 * - Il widget ne usa una copia piccola (96 x 96) in allegati-widget/: Android non accetta immagini
 *   grandi nei widget. La copia la prepara l'app aperta (dopo un ripristino, alla prima apertura);
 *   finché manca il widget mostra l'icona. Non va nel backup: si rifà dall'originale.
 */
import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import type { Db } from '@/db/database';
import { newId } from '@/db/ids';
import { setVehiclePhoto } from '@/db/vehicles';
import { squareCrop } from '@/domain/vehicle-photo';

import { commitPhotos, deletePhotoFiles, photoExists, photoUri } from './photos';

const SIDE = 512;
const JPEG_QUALITY = 0.8;
const WIDGET_SIDE = 96;
const WIDGET_DIR_NAME = 'allegati-widget';

/** Ritaglia al centro, riduce e salva in un file temporaneo. */
async function prepareSquare(sourceUri: string): Promise<{ uri: string; width: number; height: number }> {
  const original = await ImageManipulator.manipulate(sourceUri).renderAsync();
  let image = original;
  try {
    const crop = squareCrop(original.width, original.height);
    image = await ImageManipulator.manipulate(original).crop(crop).resize({ width: SIDE, height: SIDE }).renderAsync();
    const saved = await image.saveAsync({ compress: JPEG_QUALITY, format: SaveFormat.JPEG });
    return { uri: saved.uri, width: saved.width, height: saved.height };
  } finally {
    if (image !== original) image.release();
    original.release();
  }
}

/** Mette la foto all'auto (al posto di quella di prima). */
export async function saveVehiclePhoto(db: Db, vehicleId: string, sourceUri: string): Promise<void> {
  const prepared = await prepareSquare(sourceUri);
  const temp = new File(prepared.uri);
  try {
    const [saved] = await commitPhotos([
      { key: newId(), uri: prepared.uri, width: prepared.width, height: prepared.height, sizeBytes: temp.size ?? 0 },
    ]);
    let previous: string | null;
    try {
      previous = await setVehiclePhoto(db, vehicleId, saved.fileName);
    } catch (error) {
      deletePhotoFiles([saved.fileName]);
      throw error;
    }
    if (previous && previous !== saved.fileName) deletePhotoFiles([previous]);
  } finally {
    try {
      if (temp.exists) temp.delete();
    } catch {
      // la cache la ripulisce Android
    }
  }
}

/** Toglie la foto dell'auto: si torna all'icona. */
export async function removeVehiclePhoto(db: Db, vehicleId: string): Promise<void> {
  const previous = await setVehiclePhoto(db, vehicleId, null);
  if (previous) deletePhotoFiles([previous]);
}

/** Indirizzo della foto da mostrare, o null se non c'è (o il file manca). */
export function vehiclePhotoUri(fileName: string | null): string | null {
  if (!fileName || !photoExists(fileName)) return null;
  return photoUri(fileName);
}

/** La foto come testo per il widget e il report PDF; null se non c'è o non si legge. */
export function vehiclePhotoDataUri(fileName: string | null): string | null {
  if (!fileName) return null;
  try {
    const uri = vehiclePhotoUri(fileName);
    if (!uri) return null;
    return `data:image/jpeg;base64,${new File(uri).base64Sync()}`;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------- widget

function widgetDir(): Directory {
  return new Directory(Paths.document, WIDGET_DIR_NAME);
}

/**
 * Prepara (se manca) la copia piccola per il widget del veicolo mostrato e cancella le altre.
 * Solo ad app aperta. Gli errori si ignorano: il widget mostra l'icona.
 */
export async function ensureWidgetPhoto(fileName: string | null): Promise<void> {
  try {
    const dir = widgetDir();
    if (dir.exists) {
      for (const item of dir.list()) {
        if (item instanceof File && item.name !== fileName) item.delete();
      }
    }
    const source = vehiclePhotoUri(fileName);
    if (!fileName || !source) return;
    const target = new File(dir, fileName);
    if (target.exists) return;
    dir.create({ intermediates: true, idempotent: true });
    const image = await ImageManipulator.manipulate(source).resize({ width: WIDGET_SIDE, height: WIDGET_SIDE }).renderAsync();
    try {
      const saved = await image.saveAsync({ compress: JPEG_QUALITY, format: SaveFormat.JPEG });
      await new File(saved.uri).move(target);
    } finally {
      image.release();
    }
  } catch {
    // il widget è un di più
  }
}

/** La copia piccola come testo per il widget; null se non c'è ancora. Anche ad app chiusa. */
export function widgetPhotoDataUri(fileName: string | null | undefined): `data:image${string}` | null {
  if (!fileName) return null;
  try {
    const file = new File(widgetDir(), fileName);
    if (!file.exists) return null;
    return `data:image/jpeg;base64,${file.base64Sync()}`;
  } catch {
    return null;
  }
}
