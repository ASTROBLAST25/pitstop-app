/**
 * «Km non coerenti», uguale in tutti i moduli: il motivo, dove si corregge il dato vecchio e il
 * pulsante per lo Storico dei km. Lo Storico mostra l'auto scelta: per un'altra auto il pulsante non c'è.
 */
import { router } from 'expo-router';

import { conflictText, type ReadingCheck } from '@/domain/odometer';
import { useAppState } from '@/state/app-state';

import { confirm, notify } from './confirm';

export function useKmConflict(vehicleId: string | null): (check: Extract<ReadingCheck, { ok: false }>) => Promise<void> {
  const { selectedVehicle } = useAppState();
  const canOpen = vehicleId !== null && selectedVehicle?.id === vehicleId;
  return async (check) => {
    if (!canOpen || !check.conflict) {
      notify('Km non coerenti', conflictText(check), 'warning');
      return;
    }
    const open = await confirm('Km non coerenti', conflictText(check), {
      confirmLabel: 'Storico dei km',
      cancelLabel: 'Correggi',
      tone: 'warning',
      preferCancel: true,
    });
    if (open) router.push('/storico-km');
  };
}
