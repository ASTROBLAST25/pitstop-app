/** Registra il lavoro ad app chiusa (v1.5, SPEC.md P75) appena l'app è pronta e il primo avvio è finito. */
import { useEffect } from 'react';

import { useAppState } from '@/state/app-state';

import { ensureBackgroundWorkRegistered } from './task';

export function useBackgroundWork(): void {
  const { ready, onboardingDone } = useAppState();
  useEffect(() => {
    if (ready && onboardingDone) void ensureBackgroundWorkRegistered();
  }, [ready, onboardingDone]);
}
