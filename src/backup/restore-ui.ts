/**
 * Pezzi di interfaccia del backup condivisi tra le schermate (Backup e Ripristina da Drive).
 */
import { confirm, notify } from '@/components/confirm';
import type { Db } from '@/db/database';
import { getSetting, SETTING_KEYS } from '@/db/settings';

import { RestoreFailedError } from './device-files';
import { BackupError, DriveError, restore, type PreparedRestore } from './service';

/** "07/12/2026 alle 18:30" da un istante ISO. */
export function formatInstant(iso: string): string {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} alle ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** "1,2 MB" */
export function formatSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
}

export function errorMessage(error: unknown): string {
  if (error instanceof BackupError || error instanceof DriveError || error instanceof RestoreFailedError) return error.message;
  return `Qualcosa è andato storto: ${error instanceof Error ? error.message : String(error)}`;
}

/**
 * Chiede conferma e ripristina (SPEC.md §9.2, punti 3–6).
 * @returns true se il ripristino è andato a buon fine
 */
export async function confirmAndRestore(db: Db, prepared: PreparedRestore, refresh: () => Promise<void>): Promise<boolean> {
  // Al primo avvio non ci sono dati da sostituire: si mostra solo il contenuto del backup.
  const hasData = (await getSetting<boolean>(db, SETTING_KEYS.onboardingDone)) === true;
  const ok = await confirm(
    'Ripristinare questo backup?',
    hasData
      ? `${prepared.summary}\n\nI dati attuali verranno sostituiti e non potrai tornare indietro: controlla che sia il backup giusto. Se il ripristino si interrompe o dà errore, tornano da soli i dati di prima.`
      : prepared.summary,
    { confirmLabel: 'Ripristina', destructive: true },
  );
  if (!ok) {
    prepared.close();
    return false;
  }
  try {
    await restore(db, prepared);
  } catch (error) {
    await refresh();
    notify('Ripristino non riuscito', errorMessage(error));
    return false;
  }
  // refresh() aumenta dataVersion: le notifiche vengono riprogrammate da sole.
  await refresh();
  notify('Ripristino completato', 'I dati del backup sono stati ripristinati e le notifiche riprogrammate.');
  return true;
}
