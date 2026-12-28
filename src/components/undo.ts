/**
 * «Annulla» dopo un'eliminazione (P110): l'avviso in basso e cosa succede se lo si tocca o no.
 */
import type { Db } from '@/db/database';
import { restoreSnapshot, unusedFiles, type Snapshot } from '@/db/undo';
import { deletePhotoFiles } from '@/storage/photos';

import { notify, undoToast } from './confirm';

export function offerUndo(db: Db, message: string, snapshot: Snapshot, refresh: () => Promise<void>): void {
  // Le foto restano sul disco finché si può annullare. Se l'app si chiude prima, restano dei file
  // inutilizzati: nessun dato perso.
  const removeFiles = async () => deletePhotoFiles(await unusedFiles(db, snapshot.fileNames));
  undoToast(message, {
    onExpire: () => void removeFiles().catch(() => {}),
    onUndo: async () => {
      try {
        await restoreSnapshot(db, snapshot);
        await refresh();
      } catch {
        // Per esempio: l'auto è stata eliminata, o c'è già una scadenza nuova dello stesso tipo.
        notify('Annullamento non riuscito', 'Nel frattempo i dati sono cambiati e non si può rimettere quello che hai eliminato.');
        await removeFiles().catch(() => {});
      }
    },
  });
}
