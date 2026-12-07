/**
 * Nome della cartella di "Salva sul telefono" mostrato all'utente.
 */
import { folderLabel } from '../folder';

describe('nome della cartella scelta', () => {
  test('memoria interna e scheda SD: si mostra il percorso', () => {
    expect(folderLabel('content://com.android.externalstorage.documents/tree/primary%3ADocuments%2FPitStop')).toBe(
      'Documents/PitStop',
    );
    expect(folderLabel('content://com.android.externalstorage.documents/tree/1A2B-3C4D%3ABackup')).toBe('Backup');
  });

  test('radice della memoria e indirizzi strani non rompono niente', () => {
    expect(folderLabel('content://com.android.externalstorage.documents/tree/primary%3A')).toBe('memoria del telefono');
    expect(folderLabel('content://qualcosa/senza-albero')).toBe('cartella scelta');
    expect(folderLabel('content://x/tree/%E0%A4%A')).toBe('cartella scelta');
  });
});
