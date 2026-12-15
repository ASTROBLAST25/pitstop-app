/**
 * File allegati agli interventi (v1.5, SPEC.md P74): PDF e immagini scelti dalla finestra dei file
 * di Android. Stesso percorso delle foto (storage/photos.ts):
 * 1. pickDocument: il file scelto viene copiato nella cache (temporaneo) e controllato.
 * 2. commitDocuments: al salvataggio dell'intervento i file temporanei vengono copiati in
 *    `allegati/` con un nome scelto dall'app (così vanno nel backup); se il salvataggio nel
 *    database fallisce, le copie si cancellano.
 * 3. I file tolti si cancellano dal disco solo DOPO l'aggiornamento del database (deletePhotoFiles:
 *    stessa cartella delle foto).
 * Le immagini restano come sono (niente compressione): sono documenti, non foto.
 */
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { getContentUriAsync } from 'expo-file-system/legacy';
import * as IntentLauncher from 'expo-intent-launcher';

import { newId } from '@/db/ids';
import type { NewDocument } from '@/db/services';
import { checkDocument, cleanDisplayName, DOCUMENT_EXTENSION, DOCUMENT_MIME, type DocumentKind } from '@/domain/documents';

import { photoExists, photoUri } from './photos';

/** FLAG_GRANT_READ_URI_PERMISSION: l'app che apre il file lo può leggere. */
const GRANT_READ = 1;

/** File scelto, in attesa del salvataggio dell'intervento. */
export interface PendingDocument {
  key: string;
  uri: string;
  kind: DocumentKind;
  displayName: string;
  sizeBytes: number;
}

export type PickResult =
  | { status: 'canceled' }
  | { status: 'picked'; document: PendingDocument }
  | { status: 'rejected'; title: string; message: string };

/** Apre la finestra dei file di Android: un PDF o un'immagine. */
export async function pickDocument(): Promise<PickResult> {
  const picked = await DocumentPicker.getDocumentAsync({
    type: ['application/pdf', 'image/jpeg', 'image/png'],
    copyToCacheDirectory: true,
    multiple: false,
  });
  if (picked.canceled || picked.assets.length === 0) return { status: 'canceled' };
  const asset = picked.assets[0];
  const copy = new File(asset.uri);
  let sizeBytes: number | null = typeof asset.size === 'number' ? asset.size : null;
  if (sizeBytes === null) {
    try {
      sizeBytes = copy.size ?? null;
    } catch {
      sizeBytes = null;
    }
  }
  const check = checkDocument({ mimeType: asset.mimeType, name: asset.name, sizeBytes });
  if (!check.ok) {
    discardPendingDocuments([{ key: '', uri: asset.uri, kind: 'pdf', displayName: '', sizeBytes: 0 }]);
    return { status: 'rejected', title: check.title, message: check.message };
  }
  return {
    status: 'picked',
    document: {
      key: newId(),
      uri: asset.uri,
      kind: check.kind,
      displayName: cleanDisplayName(asset.name, check.kind),
      sizeBytes: sizeBytes ?? 0,
    },
  };
}

/**
 * Copia i file temporanei in allegati/. Se qualcosa va storto, cancella le copie già fatte.
 * I file temporanei restano: se il salvataggio fallisce si può riprovare.
 */
export async function commitDocuments(pending: readonly PendingDocument[]): Promise<NewDocument[]> {
  if (pending.length === 0) return [];
  const done: NewDocument[] = [];
  try {
    for (const doc of pending) {
      const fileName = `${newId()}.${DOCUMENT_EXTENSION[doc.kind]}`;
      // photoUri dà il percorso in allegati/ (stessa cartella delle foto); la crea commitPhotos o qui.
      const target = new File(photoUri(fileName));
      target.parentDirectory.create({ intermediates: true, idempotent: true });
      await new File(doc.uri).copy(target);
      done.push({ fileName, displayName: doc.displayName, mimeType: DOCUMENT_MIME[doc.kind], sizeBytes: doc.sizeBytes });
    }
  } catch (error) {
    for (const d of done) {
      try {
        const file = new File(photoUri(d.fileName));
        if (file.exists) file.delete();
      } catch {
        // al massimo resta un file orfano
      }
    }
    throw error;
  }
  return done;
}

/** Cancella file temporanei non salvati (modulo annullato o file scartato). */
export function discardPendingDocuments(pending: readonly PendingDocument[]): void {
  for (const doc of pending) {
    try {
      const file = new File(doc.uri);
      if (file.exists) file.delete();
    } catch {
      // la cache viene comunque ripulita da Android
    }
  }
}

export function documentExists(fileName: string): boolean {
  return photoExists(fileName);
}

/**
 * Apre il file con l'app adatta (lettore PDF, galleria…).
 * Errore se il file manca o se nessuna app lo sa aprire.
 */
export async function openDocument(source: { fileName: string; mimeType: string } | { uri: string; mimeType: string }): Promise<void> {
  const uri = 'fileName' in source ? photoUri(source.fileName) : source.uri;
  if (!new File(uri).exists) throw new Error('Il file non è più sul telefono.');
  const contentUri = await getContentUriAsync(uri);
  await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
    data: contentUri,
    type: source.mimeType,
    flags: GRANT_READ,
  });
}
