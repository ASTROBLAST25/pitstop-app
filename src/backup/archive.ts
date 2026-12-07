/**
 * Il file di backup completo (SPEC.md §9.1): manifest.json, data.json e la cartella allegati/.
 *
 * Qui non si toccano file del telefono: si lavora su ByteSink/ByteSource (src/backup/zip.ts),
 * così la stessa logica gira nei test sul PC.
 */
import {
  BackupError,
  DATA_NAME,
  isSafePhotoName,
  MANIFEST_NAME,
  parseData,
  parseManifest,
  PHOTO_PREFIX,
  type BackupData,
  type BackupManifest,
} from './data';
import { createZipWriter, readEntryText, readZipEntries, ZipFormatError, type ByteSink, type ByteSource, type ZipEntry } from './zip';

export interface PhotoInput {
  fileName: string;
  source: ByteSource;
}

/**
 * Scrive lo ZIP del backup. Le foto si leggono a pezzi, una alla volta.
 * @param between chiamata dopo i dati e dopo ogni foto: sul telefono lascia respirare
 *        l'interfaccia, così il backup automatico non blocca l'uso dell'app (SPEC.md §9.4).
 */
export async function writeBackupArchive(
  sink: ByteSink,
  manifest: BackupManifest,
  data: BackupData,
  photos: Iterable<PhotoInput>,
  between: () => Promise<void> = async () => undefined,
): Promise<void> {
  const zip = createZipWriter(sink);
  zip.addText(MANIFEST_NAME, JSON.stringify(manifest, null, 2));
  zip.addText(DATA_NAME, JSON.stringify(data));
  await between();
  for (const photo of photos) {
    zip.addStored(`${PHOTO_PREFIX}${photo.fileName}`, photo.source);
    await between();
  }
  zip.finish();
}

export interface OpenedBackup {
  manifest: BackupManifest;
  /** Legge e controlla data.json. */
  readData(): BackupData;
  /** Foto presenti nello ZIP, per nome del file. */
  photos: Map<string, ZipEntry>;
}

const NOT_A_BACKUP = 'Il file non è un backup di PitStop.';

/**
 * Apre un backup e controlla che sia valido (CA-22): ZIP leggibile, manifest di PitStop,
 * versione supportata. Non tocca i dati attuali.
 */
export function openBackupArchive(source: ByteSource): OpenedBackup {
  let entries: ZipEntry[];
  try {
    entries = readZipEntries(source);
  } catch (error) {
    if (error instanceof ZipFormatError) throw new BackupError(NOT_A_BACKUP);
    throw error;
  }
  const byName = new Map(entries.map((e) => [e.name, e]));
  const manifestEntry = byName.get(MANIFEST_NAME);
  const dataEntry = byName.get(DATA_NAME);
  if (!manifestEntry || !dataEntry) throw new BackupError(NOT_A_BACKUP);

  const manifest = parseManifest(readText(source, manifestEntry));

  const photos = new Map<string, ZipEntry>();
  for (const entry of entries) {
    if (!entry.name.startsWith(PHOTO_PREFIX)) continue;
    const name = entry.name.slice(PHOTO_PREFIX.length);
    if (name === '') continue;
    // Nomi con cartelle o "../" vengono ignorati: non devono poter finire fuori da allegati/.
    if (isSafePhotoName(name)) photos.set(name, entry);
  }

  return {
    manifest,
    readData: () => parseData(readText(source, dataEntry)),
    photos,
  };
}

function readText(source: ByteSource, entry: ZipEntry): string {
  try {
    return readEntryText(source, entry);
  } catch (error) {
    if (error instanceof ZipFormatError) throw new BackupError('Il backup è danneggiato: prova con un altro file.');
    throw error;
  }
}
