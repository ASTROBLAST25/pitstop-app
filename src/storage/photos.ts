/**
 * File delle foto delle fatture (SPEC.md §5.1, §11; scelta P12).
 *
 * Percorso di una foto:
 * 1. preparePhoto: dalla fotocamera o dalla galleria, la foto viene ridimensionata
 *    (lato lungo max 2.000 px) e compressa in JPEG ~70%, in un file temporaneo nella cache.
 * 2. commitPhotos: al salvataggio dell'intervento i file temporanei vengono copiati in
 *    `allegati/` (cartella documenti dell'app). Così, se l'originale viene cancellato dalla
 *    galleria, la copia resta.
 * 3. Se il salvataggio nel database fallisce, i file appena copiati vengono cancellati:
 *    nessun file parziale resta salvato.
 * 4. Le foto tolte vengono cancellate dal disco solo DOPO che il database è stato aggiornato.
 */
import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import type { NewAttachment } from '@/db/services';
import { newId } from '@/db/ids';

export const PHOTO_DIR_NAME = 'allegati';
const MAX_SIDE = 2000;
const JPEG_QUALITY = 0.7;

function photoDir(): Directory {
  return new Directory(Paths.document, PHOTO_DIR_NAME);
}

/** Foto già compressa, in attesa del salvataggio dell'intervento. */
export interface PendingPhoto {
  key: string;
  uri: string;
  width: number;
  height: number;
  sizeBytes: number;
}

/** Ridimensiona e comprime una foto in un file temporaneo. */
export async function preparePhoto(sourceUri: string): Promise<PendingPhoto> {
  // Le dimensioni si leggono dall'immagine già caricata: tengono conto della rotazione
  // salvata dalla fotocamera (una foto "verticale" può avere larghezza e altezza scambiate).
  const original = await ImageManipulator.manipulate(sourceUri).renderAsync();
  let image = original;
  try {
    if (Math.max(original.width, original.height) > MAX_SIDE) {
      const context = ImageManipulator.manipulate(original);
      image = await (original.width >= original.height
        ? context.resize({ width: MAX_SIDE })
        : context.resize({ height: MAX_SIDE })
      ).renderAsync();
    }
    const saved = await image.saveAsync({ compress: JPEG_QUALITY, format: SaveFormat.JPEG });
    const file = new File(saved.uri);
    return { key: newId(), uri: saved.uri, width: saved.width, height: saved.height, sizeBytes: file.size ?? 0 };
  } finally {
    if (image !== original) image.release();
    original.release();
  }
}

/**
 * Copia le foto temporanee in allegati/. Se qualcosa va storto, cancella le copie già fatte.
 * I file temporanei restano: se il salvataggio fallisce si può riprovare senza rifare le foto.
 */
export async function commitPhotos(pending: readonly PendingPhoto[]): Promise<NewAttachment[]> {
  if (pending.length === 0) return [];
  const dir = photoDir();
  dir.create({ intermediates: true, idempotent: true });
  const done: NewAttachment[] = [];
  try {
    for (const photo of pending) {
      const fileName = `${newId()}.jpg`;
      await new File(photo.uri).copy(new File(dir, fileName));
      done.push({ fileName, width: photo.width, height: photo.height, sizeBytes: photo.sizeBytes });
    }
  } catch (error) {
    deletePhotoFiles(done.map((d) => d.fileName));
    throw error;
  }
  return done;
}

/** Cancella file di foto in allegati/ (gli errori vengono ignorati: al massimo resta un file orfano). */
export function deletePhotoFiles(fileNames: readonly string[]): void {
  for (const name of fileNames) {
    try {
      const file = new File(photoDir(), name);
      if (file.exists) file.delete();
    } catch {
      // file già assente o non cancellabile: nessun effetto sui dati
    }
  }
}

/** Cancella foto temporanee non salvate (modulo annullato). */
export function discardPendingPhotos(pending: readonly PendingPhoto[]): void {
  for (const photo of pending) {
    try {
      const file = new File(photo.uri);
      if (file.exists) file.delete();
    } catch {
      // la cache viene comunque ripulita da Android
    }
  }
}

export function photoUri(fileName: string): string {
  return new File(photoDir(), fileName).uri;
}

export function photoExists(fileName: string): boolean {
  try {
    return new File(photoDir(), fileName).exists;
  } catch {
    return false;
  }
}

/** Solo strumenti sviluppatore: cancella tutta la cartella delle foto. */
export function deleteAllPhotos(): void {
  const dir = photoDir();
  if (dir.exists) dir.delete();
}
