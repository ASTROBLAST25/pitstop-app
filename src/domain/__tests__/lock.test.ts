/**
 * Prove delle regole del blocco (SPEC.md §10, P16, M-13).
 */
import { DEFAULT_LOCK_DELAY, lockDelayLabel, LOCK_DELAYS, normalizeLockDelay, shouldLockOnResume } from '../lock';

describe('blocco con impronta o PIN', () => {
  const t0 = Date.UTC(2026, 11, 8, 10, 0, 0);

  it('si blocca dopo almeno 60 secondi in background', () => {
    expect(shouldLockOnResume(t0, t0 + 59_999, 60)).toBe(false);
    expect(shouldLockOnResume(t0, t0 + 60_000, 60)).toBe(true);
    expect(shouldLockOnResume(t0, t0 + 10 * 60_000, 60)).toBe(true);
    expect(shouldLockOnResume(t0, t0 + 4 * 60_000, 300)).toBe(false);
  });

  it('non si blocca se non risulta uscita dall\'app', () => {
    expect(shouldLockOnResume(null, t0, 60)).toBe(false);
  });

  it('tempi di blocco', () => {
    expect(DEFAULT_LOCK_DELAY).toBe(60);
    expect(LOCK_DELAYS.map(lockDelayLabel)).toEqual(['1 minuto', '5 minuti', '15 minuti']);
    expect(normalizeLockDelay(300)).toBe(300);
    expect(normalizeLockDelay(0)).toBe(60);
    expect(normalizeLockDelay('60')).toBe(60);
    expect(normalizeLockDelay(null)).toBe(60);
  });
});
