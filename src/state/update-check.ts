/**
 * Avviso di nuova versione da GitHub (v1.2, SPEC.md P59): la richiesta a GitHub, lo scaricamento
 * del file e l'apertura dell'installazione di Android. I calcoli sono in domain/update.ts.
 *
 * - Solo nell'app vera (__DEV__ falso): in "PitStop (dev)" c'è un pulsante di prova negli
 *   strumenti sviluppatore.
 * - All'apertura, dopo il primo avvio, al massimo una volta al giorno; senza internet non succede
 *   niente (si riprova il giorno dopo o con "Cerca aggiornamenti").
 * - Verso GitHub parte solo la richiesta dell'ultima Release: nessun dato delle auto.
 * - L'installazione la conferma sempre l'utente; Android accetta il file solo se è firmato con la
 *   stessa chiave dell'app installata, quindi i dati restano.
 * - v1.5 (P71): «Aggiorna» ricorda la versione scelta. Se PitStop si riapre prima che sia installata
 *   (es. Android l'ha riavviata mentre si concedeva «Installa app sconosciute»), la pagina si
 *   ripropone subito e il file già scaricato si riusa. «Non ora» e l'aggiornamento fatto lo dimenticano.
 */
import { useRouter } from 'expo-router';
import { File, Paths } from 'expo-file-system';
import { getContentUriAsync } from 'expo-file-system/legacy';
import * as IntentLauncher from 'expo-intent-launcher';
import { useEffect } from 'react';

import type { Db } from '@/db/database';
import { useDb } from '@/db/provider';
import { deleteSetting, getSetting, setSetting, SETTING_KEYS } from '@/db/settings';
import { today } from '@/domain/clock';
import {
  canReuseDownload,
  parseLatestRelease,
  parsePendingUpdate,
  RELEASES_URL,
  shouldCheckToday,
  shouldOffer,
  snoozeFor,
  type LatestRelease,
  type UpdateSnooze,
} from '@/domain/update';

import { useAppState } from './app-state';
import { compareVersions } from '@/domain/whats-new';

import { currentAppVersion } from './whats-new';

const TIMEOUT_MS = 15_000;
const APK_FILE_NAME = 'PitStop-aggiornamento.apk';
/** FLAG_GRANT_READ_URI_PERMISSION: l'installazione di Android può leggere il file scaricato. */
const GRANT_READ = 1;

/** La versione da proporre nella pagina /aggiornamento. */
let offered: LatestRelease | null = null;
let checkedThisSession = false;

/** Il file scaricato l'ultima volta: si cancella quando non serve più (aggiornamento fatto o rimandato). */
function removeDownloadedUpdate(): void {
  try {
    const file = new File(Paths.cache, APK_FILE_NAME);
    if (file.exists) file.delete();
  } catch {
    // non importa: la cartella cache la svuota anche Android quando serve spazio
  }
}

export function getOfferedRelease(): LatestRelease | null {
  return offered;
}

/** Chiede a GitHub l'ultima Release. Errore se non c'è connessione o GitHub non risponde. */
export async function fetchLatestRelease(): Promise<LatestRelease | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(RELEASES_URL, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'PitStop' },
      signal: controller.signal,
    });
    if (response.status === 404) return null; // nessuna Release pubblicata
    if (!response.ok) throw new Error(`GitHub ha risposto ${response.status}`);
    return parseLatestRelease(await response.json());
  } finally {
    clearTimeout(timer);
  }
}

/** Prepara la pagina /aggiornamento con questa versione. */
export function offerRelease(release: LatestRelease): void {
  offered = release;
}

/** "Non ora": la stessa versione si ripropone dopo 7 giorni; l'aggiornamento avviato si dimentica. */
export async function snoozeUpdate(db: Db, release: LatestRelease): Promise<void> {
  await setSetting(db, SETTING_KEYS.updateSnooze, snoozeFor(release.version, today()));
  await deleteSetting(db, SETTING_KEYS.updatePending);
  removeDownloadedUpdate();
}

async function pendingUpdate(db: Db): Promise<LatestRelease | null> {
  return parsePendingUpdate(await getSetting<unknown>(db, SETTING_KEYS.updatePending));
}

/**
 * "Cerca aggiornamenti": 'nuova' se c'è una versione più nuova (pronta per la pagina), altrimenti
 * 'ultima'. Errore senza connessione.
 */
export async function checkForUpdateNow(db: Db): Promise<'nuova' | 'ultima'> {
  const latest = await fetchLatestRelease();
  await setSetting(db, SETTING_KEYS.updateLastCheck, today());
  if (latest && shouldOffer(latest, currentAppVersion(), null, today(), true)) {
    offerRelease(latest);
    return 'nuova';
  }
  return 'ultima';
}

/** Controllo automatico all'apertura dell'app vera: al massimo una volta al giorno. */
export function useUpdateCheckAtStartup(): void {
  const db = useDb();
  const router = useRouter();
  const { ready, onboardingDone } = useAppState();

  useEffect(() => {
    if (!ready || !onboardingDone || checkedThisSession) return;
    checkedThisSession = true;
    (async () => {
      // Aggiornamento avviato e non ancora installato: si ripropone subito, con il file già scaricato.
      const pending = await pendingUpdate(db);
      if (pending && compareVersions(pending.version, currentAppVersion()) > 0) {
        offerRelease(pending);
        router.push('/aggiornamento');
        return;
      }
      await deleteSetting(db, SETTING_KEYS.updatePending);
      removeDownloadedUpdate();
      if (__DEV__) return;
      const day = today();
      if (!shouldCheckToday(await getSetting<string>(db, SETTING_KEYS.updateLastCheck), day)) return;
      const latest = await fetchLatestRelease();
      await setSetting(db, SETTING_KEYS.updateLastCheck, day);
      const snooze = await getSetting<UpdateSnooze>(db, SETTING_KEYS.updateSnooze);
      if (latest && shouldOffer(latest, currentAppVersion(), snooze, day)) {
        offerRelease(latest);
        router.push('/aggiornamento');
      }
    })().catch(() => undefined); // senza internet: si riprova la prossima volta
  }, [db, router, ready, onboardingDone]);
}

/**
 * Scarica il file dell'app (sostituendo uno scaricato prima) e apre l'installazione di Android.
 * `onProgress` riceve un numero da 0 a 1 (null se GitHub non dice il peso).
 */
export async function downloadAndInstall(
  db: Db,
  release: LatestRelease,
  onProgress: (share: number | null) => void,
): Promise<void> {
  const file = new File(Paths.cache, APK_FILE_NAME);
  // Già scaricato e completo (es. PitStop riaperta durante l'installazione): non si riscarica.
  if (file.exists && canReuseDownload(await pendingUpdate(db), release, file.size ?? null)) {
    onProgress(1);
    await openInstaller();
    return;
  }
  if (file.exists) file.delete();
  await setSetting(db, SETTING_KEYS.updatePending, release);
  try {
    await File.downloadFileAsync(release.apkUrl, file, {
      idempotent: true,
      onProgress: ({ bytesWritten, totalBytes }) => {
        const total = totalBytes > 0 ? totalBytes : release.apkBytes;
        onProgress(total > 0 ? Math.min(1, bytesWritten / total) : null);
      },
    });
  } catch {
    if (file.exists) file.delete();
    throw new Error('Scaricamento non riuscito: controlla la connessione e riprova.');
  }
  if (!file.exists || (release.apkBytes > 0 && file.size !== release.apkBytes)) {
    if (file.exists) file.delete();
    throw new Error('Il file scaricato non è completo. Riprova.');
  }
  await openInstaller();
}

/** Riapre l'installazione del file già scaricato (es. dopo aver concesso il permesso). */
export async function openInstaller(): Promise<void> {
  const file = new File(Paths.cache, APK_FILE_NAME);
  if (!file.exists) throw new Error('Il file non c\'è più: tocca di nuovo «Aggiorna».');
  const uri = await getContentUriAsync(file.uri);
  await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
    data: uri,
    type: 'application/vnd.android.package-archive',
    flags: GRANT_READ,
  });
}
