/**
 * Google Drive (SPEC.md §9.4): tutto il codice che parla con Google sta qui.
 *
 * - Accesso: modulo gratuito "Original" di @react-native-google-signin, ambito drive.file:
 *   l'app vede SOLO i file che ha creato lei, non il resto del Drive.
 * - Drive: chiamate dirette all'API REST v3. Il caricamento è "riprendibile" (uploadType=resumable):
 *   si apre una sessione e poi il file parte direttamente dal disco, senza passare in memoria.
 *
 * L'app vera e quella di prova usano lo stesso progetto Google, quindi vedono gli stessi file:
 * per questo ogni ricerca, elenco o cancellazione è limitata alla cartella della variante
 * ("PitStop Backup" o "PitStop Backup (dev)") e ai file marcati come backup dell'app.
 */
import {
  GoogleSignin,
  isErrorWithCode,
  isSuccessResponse,
  statusCodes,
} from '@react-native-google-signin/google-signin';
import Constants from 'expo-constants';
import { File, UploadType } from 'expo-file-system';

const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';
const FOLDER_MIME = 'application/vnd.google-apps.folder';
const ZIP_MIME = 'application/zip';
/** Etichetta (appProperties) dei file creati dall'app: solo questi si possono cancellare. */
const APP_TAG_KEY = 'pitstop';
const APP_TAG_BACKUP = 'backup';
const APP_TAG_FOLDER = 'cartella';

/** Backup da tenere su Drive (P13): i più vecchi vengono cancellati. */
export const DRIVE_KEEP_BACKUPS = 10;

export type DriveErrorKind = 'offline' | 'auth' | 'quota' | 'config' | 'cancelled' | 'other';

/** Errore di Drive con un messaggio già adatto all'utente. */
export class DriveError extends Error {
  constructor(
    readonly kind: DriveErrorKind,
    message: string,
  ) {
    super(message);
  }
}

const MESSAGES = {
  offline: 'Nessuna connessione: riprova più tardi.',
  auth: 'Ricollega Google Drive: l\'accesso è scaduto o è stato revocato.',
  config: 'Google Drive non è configurato in questa versione dell\'app.',
  developer:
    'Google ha rifiutato l\'accesso: la configurazione del progetto Google Cloud non corrisponde a questa app (SPEC.md §14.6).',
};

// ---------------------------------------------------------------- configurazione

interface ExtraConfig {
  googleWebClientId?: string;
  appVariant?: string;
}

function extra(): ExtraConfig {
  return (Constants.expoConfig?.extra ?? {}) as ExtraConfig;
}

/** false se manca l'ID client di Google: la sezione Drive mostra "Non configurato". */
export function isDriveConfigured(): boolean {
  return Boolean(extra().googleWebClientId);
}

/** "PitStop Backup", oppure "PitStop Backup (dev)" per la variante di prova. */
export function driveFolderName(): string {
  return extra().appVariant === 'development' ? 'PitStop Backup (dev)' : 'PitStop Backup';
}

let configured = false;
function configure(): void {
  if (configured) return;
  const webClientId = extra().googleWebClientId;
  if (!webClientId) throw new DriveError('config', MESSAGES.config);
  GoogleSignin.configure({ webClientId, scopes: [DRIVE_SCOPE] });
  configured = true;
}

function translateSignInError(error: unknown): DriveError {
  if (error instanceof DriveError) return error;
  if (isErrorWithCode(error)) {
    if (error.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
      return new DriveError('other', 'Servono i servizi Google Play aggiornati per collegare Drive.');
    }
    if (error.code === '7') return new DriveError('offline', MESSAGES.offline);
    if (error.code === '10') return new DriveError('config', MESSAGES.developer);
    if (error.code === statusCodes.SIGN_IN_REQUIRED) return new DriveError('auth', MESSAGES.auth);
  }
  const text = error instanceof Error ? error.message : String(error);
  return new DriveError('other', `Collegamento a Google non riuscito: ${text}`);
}

// ---------------------------------------------------------------- accesso

/**
 * "Collega Google Drive": scelta dell'account e consenso per drive.file.
 * Restituisce l'email dell'account, oppure null se l'utente ha annullato.
 */
export async function connectDrive(): Promise<string | null> {
  try {
    configure();
    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    const response = await GoogleSignin.signIn();
    if (!isSuccessResponse(response)) return null;
    let scopes = response.data.scopes;
    if (!scopes.includes(DRIVE_SCOPE)) {
      const added = await GoogleSignin.addScopes({ scopes: [DRIVE_SCOPE] });
      if (!added || !isSuccessResponse(added)) {
        await GoogleSignin.signOut().catch(() => null);
        return null;
      }
      scopes = added.data.scopes;
    }
    if (!scopes.includes(DRIVE_SCOPE)) {
      await GoogleSignin.signOut().catch(() => null);
      throw new DriveError('auth', 'Senza il permesso per Google Drive l\'app non può salvare i backup.');
    }
    return response.data.user.email;
  } catch (error) {
    throw translateSignInError(error);
  }
}

/** "Scollega": revoca l'accesso dell'app. I file su Drive restano. */
export async function disconnectDrive(): Promise<void> {
  try {
    configure();
    await GoogleSignin.revokeAccess();
  } catch {
    // già revocato o senza rete: si scollega comunque in locale
  }
  await GoogleSignin.signOut().catch(() => null);
}

async function accessToken(): Promise<string> {
  try {
    configure();
    if (!GoogleSignin.getCurrentUser()) {
      const silent = await GoogleSignin.signInSilently();
      if (silent.type !== 'success') throw new DriveError('auth', MESSAGES.auth);
    }
    const tokens = await GoogleSignin.getTokens();
    return tokens.accessToken;
  } catch (error) {
    const translated = translateSignInError(error);
    // Un errore sconosciuto nel rinnovo del permesso vuol dire quasi sempre "ricollega".
    throw translated.kind === 'other' ? new DriveError('auth', MESSAGES.auth) : translated;
  }
}

// ---------------------------------------------------------------- richieste

async function googleMessage(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { error?: { message?: string; errors?: { reason?: string }[] } };
    return body.error?.message ?? `errore ${response.status}`;
  } catch {
    return `errore ${response.status}`;
  }
}

async function failure(response: Response): Promise<DriveError> {
  const message = await googleMessage(response);
  if (response.status === 401) return new DriveError('auth', MESSAGES.auth);
  if (response.status === 403 && /quota|storage/i.test(message)) {
    return new DriveError('quota', `Spazio di Google Drive pieno: ${message}`);
  }
  return new DriveError('other', `Google Drive ha risposto con un errore: ${message}`);
}

/**
 * Richiesta autenticata. Con un 401 si butta il permesso in memoria e si riprova una volta;
 * se fallisce ancora, "Ricollega Google Drive".
 */
async function driveFetch(url: string, init: RequestInit = {}): Promise<Response> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const token = await accessToken();
    let response: Response;
    try {
      response = await fetch(url, { ...init, headers: { ...(init.headers as Record<string, string>), Authorization: `Bearer ${token}` } });
    } catch {
      throw new DriveError('offline', MESSAGES.offline);
    }
    if (response.status === 401 && attempt === 0) {
      await GoogleSignin.clearCachedAccessToken(token).catch(() => null);
      continue;
    }
    if (!response.ok) throw await failure(response);
    return response;
  }
  throw new DriveError('auth', MESSAGES.auth);
}

function q(value: string): string {
  return `'${value.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
}

// ---------------------------------------------------------------- cartella

/**
 * Restituisce l'id della cartella dei backup, creandola se manca (o se l'utente l'ha cancellata).
 * @param knownId l'id salvato l'ultima volta, se c'è
 */
export async function ensureBackupFolder(knownId: string | null): Promise<string> {
  if (knownId) {
    try {
      const response = await driveFetch(`${API}/files/${encodeURIComponent(knownId)}?fields=id,trashed`);
      const folder = (await response.json()) as { id: string; trashed?: boolean };
      if (!folder.trashed) return folder.id;
    } catch (error) {
      // 404 = cancellata davvero: la si cerca o la si ricrea; gli altri errori si fermano qui.
      if (!(error instanceof DriveError) || error.kind !== 'other') throw error;
    }
  }
  const name = driveFolderName();
  const query = `name = ${q(name)} and mimeType = ${q(FOLDER_MIME)} and trashed = false`;
  const found = await driveFetch(`${API}/files?q=${encodeURIComponent(query)}&fields=files(id)&orderBy=createdTime&pageSize=1`);
  const list = (await found.json()) as { files?: { id: string }[] };
  if (list.files && list.files.length > 0) return list.files[0].id;

  const created = await driveFetch(`${API}/files?fields=id`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=UTF-8' },
    body: JSON.stringify({ name, mimeType: FOLDER_MIME, appProperties: { [APP_TAG_KEY]: APP_TAG_FOLDER } }),
  });
  return ((await created.json()) as { id: string }).id;
}

// ---------------------------------------------------------------- backup

export interface DriveBackup {
  id: string;
  name: string;
  sizeBytes: number;
  /** ISO 8601 */
  createdTime: string;
  /** Creato da questa app (si può cancellare per la conservazione). */
  ownedByApp: boolean;
}

/** Carica lo ZIP nella cartella dei backup con un upload riprendibile. */
export async function uploadBackup(file: File, folderId: string): Promise<string> {
  const size = file.size ?? 0;
  const session = await driveFetch(`${UPLOAD_API}/files?uploadType=resumable&fields=id`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json; charset=UTF-8',
      'X-Upload-Content-Type': ZIP_MIME,
      'X-Upload-Content-Length': String(size),
    },
    body: JSON.stringify({
      name: file.name,
      parents: [folderId],
      mimeType: ZIP_MIME,
      appProperties: { [APP_TAG_KEY]: APP_TAG_BACKUP },
    }),
  });
  const location = session.headers.get('location') ?? session.headers.get('Location');
  if (!location) throw new DriveError('other', 'Google Drive non ha aperto il caricamento: riprova.');

  const token = await accessToken();
  let result;
  try {
    result = await file.upload(location, {
      httpMethod: 'PUT',
      uploadType: UploadType.BINARY_CONTENT,
      headers: { 'Content-Type': ZIP_MIME, Authorization: `Bearer ${token}` },
    });
  } catch {
    throw new DriveError('offline', 'Caricamento interrotto: controlla la connessione e riprova.');
  }
  if (result.status === 401) throw new DriveError('auth', MESSAGES.auth);
  if (result.status < 200 || result.status >= 300) {
    let message = `errore ${result.status}`;
    try {
      message = (JSON.parse(result.body) as { error?: { message?: string } }).error?.message ?? message;
    } catch {
      // risposta non JSON
    }
    if (result.status === 403 && /quota|storage/i.test(message)) {
      throw new DriveError('quota', `Spazio di Google Drive pieno: ${message}`);
    }
    throw new DriveError('other', `Caricamento su Drive non riuscito: ${message}`);
  }
  try {
    return (JSON.parse(result.body) as { id: string }).id;
  } catch {
    return '';
  }
}

/** Backup nella cartella, dal più recente. */
export async function listBackups(folderId: string): Promise<DriveBackup[]> {
  const query = `${q(folderId)} in parents and trashed = false and mimeType = ${q(ZIP_MIME)}`;
  const response = await driveFetch(
    `${API}/files?q=${encodeURIComponent(query)}&orderBy=createdTime desc&pageSize=200&fields=files(id,name,size,createdTime,appProperties)`,
  );
  const body = (await response.json()) as {
    files?: { id: string; name: string; size?: string; createdTime: string; appProperties?: Record<string, string> }[];
  };
  return (body.files ?? []).map((f) => ({
    id: f.id,
    name: f.name,
    sizeBytes: Number(f.size ?? 0),
    createdTime: f.createdTime,
    ownedByApp: f.appProperties?.[APP_TAG_KEY] === APP_TAG_BACKUP,
  }));
}

/** Tiene i 10 backup più recenti creati dall'app; cancella gli altri (solo quelli dell'app). */
export async function pruneBackups(folderId: string): Promise<number> {
  const ours = (await listBackups(folderId)).filter((b) => b.ownedByApp);
  let deleted = 0;
  for (const old of ours.slice(DRIVE_KEEP_BACKUPS)) {
    try {
      await driveFetch(`${API}/files/${encodeURIComponent(old.id)}`, { method: 'DELETE' });
      deleted += 1;
    } catch {
      // ci si riprova al prossimo backup
    }
  }
  return deleted;
}

/** Scarica un backup in un file locale. */
export async function downloadBackup(id: string, destination: File): Promise<void> {
  const token = await accessToken();
  if (destination.exists) destination.delete();
  try {
    await File.downloadFileAsync(`${API}/files/${encodeURIComponent(id)}?alt=media`, destination, {
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch (error) {
    if (destination.exists) destination.delete();
    const text = error instanceof Error ? error.message : String(error);
    if (/401|403/.test(text)) throw new DriveError('auth', MESSAGES.auth);
    throw new DriveError('offline', 'Scaricamento non riuscito: controlla la connessione e riprova.');
  }
}
