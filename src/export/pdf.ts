/**
 * "Report PDF" (v1.1, SPEC.md §9.5): stampa in PDF A4 lo storico di un veicolo, poi
 * - "Salva sul telefono": lo copia in una cartella scelta dall'utente (la prima volta o con
 *   "Cambia cartella"), visibile con l'app dei file (su Samsung "Archivio");
 * - "Condividi o stampa": apre il menu di condivisione di Android (stampa, Drive, WhatsApp, Gmail…).
 *
 * Il PDF si prepara in una cartella della cache tutta sua, svuotata a ogni nuovo report: l'app che
 * lo riceve potrebbe leggerlo ancora dopo la chiusura del menu.
 */
import { Directory, File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';

import { folderLabel } from '@/backup/folder';
import { pickFolder } from '@/backup/service';
import type { Db } from '@/db/database';
import { loadReportData } from '@/db/report';
import { deleteSetting, getSetting, setSetting, SETTING_KEYS } from '@/db/settings';
import { today } from '@/domain/clock';
import { buildReportHtml, REPORT_PAGE, reportFileName, type ReportOptions } from '@/domain/report';
import { vehiclePhotoDataUri } from '@/storage/vehicle-photo';

const CACHE_DIR = 'report-pdf';

/** Crea il PDF nella cache, con un nome leggibile. */
async function createReportPdf(db: Db, vehicleId: string, options: ReportOptions): Promise<File> {
  const date = today();
  const data = await loadReportData(db, vehicleId, date);
  const printed = await Print.printToFileAsync({
    html: buildReportHtml(data, { ...options, vehiclePhoto: vehiclePhotoDataUri(data.vehicle.photoFile ?? null) }),
    width: REPORT_PAGE.width,
    height: REPORT_PAGE.height,
  });

  const folder = new Directory(Paths.cache, CACHE_DIR);
  if (folder.exists) folder.delete();
  folder.create({ intermediates: true, idempotent: true });
  // expo-print dà un nome a caso: lo si sposta con un nome leggibile.
  const pdf = new File(folder, reportFileName(data.vehicle.name, date));
  await new File(printed.uri).move(pdf);
  return pdf;
}

export async function shareVehicleReport(db: Db, vehicleId: string, options: ReportOptions): Promise<void> {
  if (!(await Sharing.isAvailableAsync())) throw new Error('La condivisione non è disponibile su questo telefono.');
  const pdf = await createReportPdf(db, vehicleId, options);
  await Sharing.shareAsync(pdf.uri, { mimeType: 'application/pdf', dialogTitle: 'Invia il report PDF' });
}

export interface SavedReport {
  fileName: string;
  /** "Documents/PitStop" */
  folder: string;
}

/**
 * "Salva sul telefono": la cartella si sceglie la prima volta (o con `chooseFolder`), poi si ricorda.
 * Un PDF dello stesso veicolo creato lo stesso giorno prende il posto di quello di prima.
 * @returns null se l'utente ha chiuso la scelta della cartella senza sceglierne una
 */
export async function saveVehicleReportToPhone(
  db: Db,
  vehicleId: string,
  options: ReportOptions,
  chooseFolder: boolean,
): Promise<SavedReport | null> {
  let folder = chooseFolder ? null : await savedReportFolder(db);
  if (!folder) {
    folder = await pickFolder();
    if (!folder) return null;
    await setSetting(db, SETTING_KEYS.reportFolderUri, folder.uri);
  }
  const pdf = await createReportPdf(db, vehicleId, options);
  try {
    await pdf.copy(folder, { overwrite: true });
  } catch {
    // Cartella spostata, cancellata o permesso tolto: la prossima volta si sceglie di nuovo.
    await deleteSetting(db, SETTING_KEYS.reportFolderUri);
    throw new Error("Non riesco a salvare nella cartella scelta: forse è stata spostata o cancellata. Riprova e scegline un'altra.");
  }
  return { fileName: pdf.name, folder: folderLabel(folder.uri) };
}

/** La cartella scelta in precedenza, se esiste ancora e l'app può ancora usarla. */
async function savedReportFolder(db: Db): Promise<Directory | null> {
  const uri = await getSetting<string>(db, SETTING_KEYS.reportFolderUri);
  if (!uri) return null;
  try {
    const folder = new Directory(uri);
    return folder.exists ? folder : null;
  } catch {
    return null;
  }
}

/** Cartella attuale dei report, da mostrare (null se non ancora scelta). */
export async function reportFolderLabel(db: Db): Promise<string | null> {
  const uri = await getSetting<string>(db, SETTING_KEYS.reportFolderUri);
  return uri ? folderLabel(uri) : null;
}
