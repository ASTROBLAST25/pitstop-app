/**
 * Identificativi univoci (UUID) generati sul telefono (SPEC.md §5.2).
 * Nei test questo modulo viene sostituito con un generatore prevedibile.
 */
import { randomUUID } from 'expo-crypto';

export function newId(): string {
  return randomUUID();
}
