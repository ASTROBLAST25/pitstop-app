/**
 * Blocco con impronta o PIN (SPEC.md §10, S16, S18, P16).
 *
 * - Disattivo di default; si attiva da Impostazioni → Sicurezza solo se il telefono ha un blocco
 *   schermo (PIN, sequenza o password), e dopo uno sblocco riuscito.
 * - Quando è attivo l'app è bloccata all'avvio e quando si torna dopo almeno N secondi
 *   in un'altra app (domain/lock.ts). Lo sblocco si chiede da solo una volta; se si annulla
 *   o fallisce resta la schermata con "Sblocca", senza riproporlo in continuazione.
 * - Durante lo sblocco l'app può andare in background (schermata del PIN di Android):
 *   quei passaggi non contano.
 * - Se il telefono non ha più un blocco schermo, il blocco dell'app si disattiva e lo dice,
 *   per non lasciare l'utente chiuso fuori.
 * - Le impostazioni del blocco sono di questo telefono: non vanno nei backup.
 * - Finché il blocco è attivo, l'anteprima di PitStop nelle app recenti è nascosta (P29).
 */
import * as LocalAuthentication from 'expo-local-authentication';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { notify } from '@/components/confirm';
import { useDb } from '@/db/provider';
import { getSetting, setSetting, SETTING_KEYS } from '@/db/settings';
import { normalizeLockDelay, shouldLockOnResume } from '@/domain/lock';

import { setRecentsPreviewHidden } from './recents-privacy';

interface LockStatus {
  /** false finché le impostazioni non sono lette (la schermata iniziale resta visibile). */
  loaded: boolean;
  enabled: boolean;
  delaySeconds: number;
  locked: boolean;
}

export type EnableResult = 'ok' | 'no_screen_lock' | 'not_confirmed';

export interface LockApi extends LockStatus {
  /** Mostra la richiesta di impronta o PIN; se va a buon fine sblocca l'app. */
  unlock(): Promise<void>;
  /** Attiva il blocco dopo uno sblocco di prova riuscito. */
  enable(): Promise<EnableResult>;
  disable(): Promise<void>;
  setDelay(seconds: number): Promise<void>;
}

const LockContext = createContext<LockApi | null>(null);

const NO_SCREEN_LOCK_MESSAGE =
  'Il telefono non ha più un blocco schermo (PIN, sequenza o password), quindi ho disattivato il blocco di PitStop. Puoi riattivarlo da Impostazioni → Sicurezza dopo aver impostato un blocco schermo.';

/** true se il telefono ha almeno un PIN, una sequenza o una password. */
async function hasScreenLock(): Promise<boolean> {
  try {
    return (await LocalAuthentication.getEnrolledLevelAsync()) >= LocalAuthentication.SecurityLevel.SECRET;
  } catch {
    // Meglio un blocco disattivato (e detto) che un'app che non si apre più.
    return false;
  }
}

export function LockProvider({ children }: { children: ReactNode }) {
  const db = useDb();
  const [status, setStatus] = useState<LockStatus>({ loaded: false, enabled: false, delaySeconds: 60, locked: false });
  const authenticating = useRef(false);
  const backgroundAt = useRef<number | null>(null);
  const statusRef = useRef(status);
  useEffect(() => {
    statusRef.current = status;
  });

  const turnOffForMissingScreenLock = useCallback(async () => {
    await setSetting(db, SETTING_KEYS.lockEnabled, false);
    setStatus((s) => ({ ...s, enabled: false, locked: false }));
    notify('Blocco disattivato', NO_SCREEN_LOCK_MESSAGE, 'warning');
  }, [db]);

  /** Richiesta di impronta, volto o PIN del telefono. */
  const authenticate = useCallback(async (promptMessage: string): Promise<boolean> => {
    if (authenticating.current) return false;
    authenticating.current = true;
    try {
      const result = await LocalAuthentication.authenticateAsync({
        promptMessage,
        cancelLabel: 'Annulla',
        biometricsSecurityLevel: 'weak',
        requireConfirmation: false,
      });
      return result.success;
    } catch {
      return false;
    } finally {
      authenticating.current = false;
      // L'uscita verso la schermata del PIN non conta come "app in background".
      backgroundAt.current = null;
    }
  }, []);

  const unlock = useCallback(async () => {
    if (await authenticate('Sblocca PitStop')) {
      setStatus((s) => ({ ...s, locked: false }));
      return;
    }
    // Sblocco annullato o fallito: si resta bloccati, tranne se il blocco schermo è sparito.
    if (!(await hasScreenLock())) await turnOffForMissingScreenLock();
  }, [authenticate, turnOffForMissingScreenLock]);

  // Lettura delle impostazioni all'avvio.
  useEffect(() => {
    let active = true;
    (async () => {
      const [enabled, delay] = await Promise.all([
        getSetting<boolean>(db, SETTING_KEYS.lockEnabled),
        getSetting<number>(db, SETTING_KEYS.lockDelaySeconds),
      ]);
      const delaySeconds = normalizeLockDelay(delay);
      if (enabled === true && !(await hasScreenLock())) {
        if (!active) return;
        setStatus({ loaded: true, enabled: false, delaySeconds, locked: false });
        await setSetting(db, SETTING_KEYS.lockEnabled, false);
        notify('Blocco disattivato', NO_SCREEN_LOCK_MESSAGE, 'warning');
        return;
      }
      if (!active) return;
      setStatus({ loaded: true, enabled: enabled === true, delaySeconds, locked: enabled === true });
      // Lo sblocco si propone da solo una volta, all'avvio; poi resta il pulsante "Sblocca".
      if (enabled === true) unlock();
    })().catch(() => {
      // Impostazioni illeggibili: l'app si apre senza blocco piuttosto che restare chiusa.
      if (active) setStatus((s) => ({ ...s, loaded: true }));
    });
    return () => {
      active = false;
    };
  }, [db, unlock]);

  // Anteprima nelle app recenti nascosta finché il blocco è attivo.
  useEffect(() => {
    if (status.loaded) setRecentsPreviewHidden(status.enabled);
  }, [status.loaded, status.enabled]);

  // Uscita e ritorno nell'app.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (next) => {
      if (authenticating.current) return;
      if (next === 'background') {
        backgroundAt.current = Date.now();
        return;
      }
      if (next !== 'active') return;
      const leftAt = backgroundAt.current;
      backgroundAt.current = null;
      const current = statusRef.current;
      if (!current.loaded || !current.enabled || current.locked) return;
      // Si blocca subito, senza attese, così il contenuto non si vede. Se nel frattempo il
      // telefono ha perso il blocco schermo, se ne accorge lo sblocco (unlock).
      if (shouldLockOnResume(leftAt, Date.now(), current.delaySeconds)) {
        setStatus((s) => (s.enabled ? { ...s, locked: true } : s));
        // Anche qui lo sblocco si propone da solo una volta.
        unlock();
      }
    });
    return () => subscription.remove();
  }, [unlock]);

  const enable = useCallback(async (): Promise<EnableResult> => {
    if (!(await hasScreenLock())) return 'no_screen_lock';
    if (!(await authenticate('Conferma per attivare il blocco'))) return 'not_confirmed';
    await setSetting(db, SETTING_KEYS.lockEnabled, true);
    setStatus((s) => ({ ...s, enabled: true, locked: false }));
    return 'ok';
  }, [authenticate, db]);

  const disable = useCallback(async () => {
    await setSetting(db, SETTING_KEYS.lockEnabled, false);
    setStatus((s) => ({ ...s, enabled: false, locked: false }));
  }, [db]);

  const setDelay = useCallback(
    async (seconds: number) => {
      const value = normalizeLockDelay(seconds);
      await setSetting(db, SETTING_KEYS.lockDelaySeconds, value);
      setStatus((s) => ({ ...s, delaySeconds: value }));
    },
    [db],
  );

  return (
    <LockContext.Provider value={{ ...status, unlock, enable, disable, setDelay }}>{children}</LockContext.Provider>
  );
}

export function useLock(): LockApi {
  const value = useContext(LockContext);
  if (!value) throw new Error('useLock va usato dentro LockProvider');
  return value;
}
