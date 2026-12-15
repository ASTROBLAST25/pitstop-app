/**
 * La richiesta a GitHub dell'ultima Release (v1.2, SPEC.md P59). Senza React né navigazione, così la
 * usa anche il lavoro ad app chiusa (v1.5, P75). Verso GitHub non parte nessun dato delle auto.
 */
import { parseLatestRelease, RELEASES_URL, type LatestRelease } from '@/domain/update';

const TIMEOUT_MS = 15_000;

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
