/**
 * "Esporta CSV" (SPEC.md §9.3): un unico ZIP con veicoli.csv, interventi.csv, manutenzioni.csv,
 * scadenze.csv e rifornimenti.csv, condiviso con il menu di Android (Drive, Gmail…).
 *
 * Non è un backup: non cambia la data dell'ultimo backup e non si può ripristinare.
 * Lo ZIP sta in una cartella della cache tutta sua (quella dei backup viene svuotata da
 * ogni nuovo backup).
 */
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import { createZipWriter, memorySink } from '@/backup/zip';
import { buildCsvFiles } from '@/db/csv-export';
import type { Db } from '@/db/database';
import { today } from '@/domain/clock';

const CACHE_DIR = 'esportazione-csv';

/** "pitstop-dati-csv-20261208.zip" (data locale). */
export function csvZipName(date: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `pitstop-dati-csv-${date.getFullYear()}${p(date.getMonth() + 1)}${p(date.getDate())}.zip`;
}

export async function shareCsvExport(db: Db): Promise<void> {
  if (!(await Sharing.isAvailableAsync())) throw new Error('La condivisione non è disponibile su questo telefono.');
  const files = await buildCsvFiles(db, today());

  // I CSV sono piccoli (niente foto): lo ZIP si prepara in memoria.
  const sink = memorySink();
  const zip = createZipWriter(sink);
  for (const file of files) zip.addText(file.name, file.text);
  zip.finish();

  const folder = new Directory(Paths.cache, CACHE_DIR);
  if (folder.exists) folder.delete();
  folder.create({ intermediates: true, idempotent: true });
  const zipFile = new File(folder, csvZipName(new Date()));
  zipFile.create();
  await zipFile.write(sink.bytes());
  // Il file resta nella cache fino alla prossima esportazione: l'app che lo riceve potrebbe
  // leggerlo ancora dopo la chiusura del menu.
  await Sharing.shareAsync(zipFile.uri, { mimeType: 'application/zip', dialogTitle: 'Invia i file CSV' });
}
