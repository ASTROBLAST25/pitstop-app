/**
 * File allegati agli interventi (v1.5, SPEC.md P74; scelte dell'utente del 15/12/2026):
 * solo PDF e immagini (JPEG, PNG), fino a 10 MB ciascuno, al massimo 10 per intervento.
 * Vanno nel backup (anche su Drive) come le foto.
 *
 * Qui solo le regole, senza file né database (così si provano nei test sul PC).
 */

/** Massimo di file per intervento (come le foto). */
export const MAX_DOCUMENTS = 10;
/** Grandezza massima di un file: 10 MB. */
export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;
/** Lunghezza massima del nome mostrato. */
const MAX_NAME_LENGTH = 120;

export type DocumentKind = 'pdf' | 'jpeg' | 'png';

/** Tipo MIME da salvare e da passare all'app che apre il file. */
export const DOCUMENT_MIME: Record<DocumentKind, string> = {
  pdf: 'application/pdf',
  jpeg: 'image/jpeg',
  png: 'image/png',
};

/** Estensione del file salvato in allegati/. */
export const DOCUMENT_EXTENSION: Record<DocumentKind, string> = { pdf: 'pdf', jpeg: 'jpg', png: 'png' };

/**
 * Che file è: dal tipo MIME o, se l'app da cui arriva non lo dice bene (es.
 * "application/octet-stream"), dall'estensione del nome. null = non accettato.
 */
export function documentKind(mimeType: string | null | undefined, name: string | null | undefined): DocumentKind | null {
  const mime = (mimeType ?? '').toLowerCase().split(';')[0].trim();
  if (mime === 'application/pdf') return 'pdf';
  if (mime === 'image/jpeg' || mime === 'image/jpg') return 'jpeg';
  if (mime === 'image/png') return 'png';
  const ext = /\.([A-Za-z0-9]+)$/.exec((name ?? '').trim())?.[1]?.toLowerCase();
  if (ext === 'pdf') return 'pdf';
  if (ext === 'jpg' || ext === 'jpeg') return 'jpeg';
  if (ext === 'png') return 'png';
  return null;
}

/** Il tipo di un file già salvato (dal tipo MIME scritto nel database). */
export function storedDocumentKind(mimeType: string): DocumentKind {
  return documentKind(mimeType, null) ?? 'pdf';
}

/** Il nome da mostrare: senza cartelle né caratteri di controllo, accorciato se lunghissimo. */
export function cleanDisplayName(name: string | null | undefined, kind: DocumentKind): string {
  const base = (name ?? '').split(/[\\/]/).pop() ?? '';
  const clean = base.replace(/[\u0000-\u001f\u007f]/g, '').trim();
  if (clean === '') return kind === 'pdf' ? 'Documento.pdf' : `Immagine.${DOCUMENT_EXTENSION[kind]}`;
  if (clean.length <= MAX_NAME_LENGTH) return clean;
  const dot = clean.lastIndexOf('.');
  const ext = dot > 0 && clean.length - dot <= 6 ? clean.slice(dot) : '';
  return `${clean.slice(0, MAX_NAME_LENGTH - ext.length - 1)}…${ext}`;
}

export type DocumentCheck = { ok: true; kind: DocumentKind } | { ok: false; title: string; message: string };

/** Controlla un file scelto: tipo e grandezza. */
export function checkDocument(input: { mimeType: string | null | undefined; name: string | null | undefined; sizeBytes: number | null }): DocumentCheck {
  const kind = documentKind(input.mimeType, input.name);
  if (!kind) {
    return { ok: false, title: 'File non adatto', message: 'Puoi allegare solo PDF o immagini (JPG, PNG).' };
  }
  if (input.sizeBytes !== null && input.sizeBytes > MAX_DOCUMENT_BYTES) {
    return {
      ok: false,
      title: 'File troppo grande',
      message: `Questo file pesa ${formatFileSize(input.sizeBytes)}: si possono allegare file fino a 10 MB.`,
    };
  }
  return { ok: true, kind };
}

/** "180 KB", "1,2 MB". */
export function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
}
