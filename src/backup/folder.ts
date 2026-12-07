/**
 * Nome leggibile della cartella scelta per "Salva sul telefono" (SPEC.md §9.1).
 *
 * Android restituisce un indirizzo come
 *   content://com.android.externalstorage.documents/tree/primary%3ADocuments%2FPitStop
 * e all'utente si mostra "Documents/PitStop".
 */
export function folderLabel(uri: string): string {
  const tree = uri.split('/tree/')[1];
  if (!tree) return 'cartella scelta';
  let id: string;
  try {
    id = decodeURIComponent(tree.split('/')[0]);
  } catch {
    return 'cartella scelta';
  }
  // "primary:Documents/PitStop" (memoria interna) o "1A2B-3C4D:Backup" (scheda SD): conta il percorso.
  const path = id.includes(':') ? id.slice(id.indexOf(':') + 1) : id;
  return path === '' ? 'memoria del telefono' : path;
}
