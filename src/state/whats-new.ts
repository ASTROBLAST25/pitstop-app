/**
 * Pagina delle novità dopo un aggiornamento (v1.1, SPEC.md §6.2 S21).
 *
 * Si usa nelle schede (dopo il primo avvio, con la navigazione già pronta): una volta per
 * apertura decide se aprire /novita. Con il blocco attivo la pagina si apre sotto la schermata
 * di blocco e si vede dopo lo sblocco.
 * Dalla v1.2 (P60) apre anche il tutorial, una volta: sotto le Novità, così si vede dopo averle chiuse.
 */
import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import { useEffect } from 'react';

import type { Db } from '@/db/database';
import { useDb } from '@/db/provider';
import { getSetting, setSetting, SETTING_KEYS } from '@/db/settings';
import { startupPages } from '@/domain/tutorial';
import { decideWhatsNew, VERSION_BEFORE_WHATS_NEW } from '@/domain/whats-new';

import { useAppState } from './app-state';
import { wasSetupThisSession } from './session';

let checkedThisSession = false;

export function currentAppVersion(): string {
  return Constants.expoConfig?.version ?? '0';
}

/** Segna come viste le novità fino alla versione installata. */
export async function markWhatsNewSeen(db: Db): Promise<void> {
  await setSetting(db, SETTING_KEYS.whatsNewSeenVersion, currentAppVersion());
}

export function useWhatsNewAtStartup(): void {
  const db = useDb();
  const router = useRouter();
  const { ready, onboardingDone } = useAppState();

  useEffect(() => {
    if (!ready || !onboardingDone || checkedThisSession) return;
    checkedThisSession = true;
    (async () => {
      const seenVersion = await getSetting<string>(db, SETTING_KEYS.whatsNewSeenVersion);
      const tutorialSeen = (await getSetting<boolean>(db, SETTING_KEYS.tutorialSeen)) === true;
      const decision = decideWhatsNew({
        onboardingDone,
        setupThisSession: wasSetupThisSession(),
        seenVersion,
        currentVersion: currentAppVersion(),
      });
      if (decision.kind === 'mark-seen') {
        await setSetting(db, SETTING_KEYS.whatsNewSeenVersion, decision.version);
      }
      for (const page of startupPages({ showWhatsNew: decision.kind === 'show', tutorialSeen })) {
        if (page === 'tutorial') {
          // La pagina segna il tutorial come visto.
          router.push('/tutorial');
        } else {
          // "da": la versione già vista (esclusa). La pagina segna le novità come viste.
          router.push({ pathname: '/novita', params: { da: seenVersion ?? VERSION_BEFORE_WHATS_NEW } });
        }
      }
    })().catch(() => undefined);
  }, [db, router, ready, onboardingDone]);
}
