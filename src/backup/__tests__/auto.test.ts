/**
 * Quando parte il backup automatico su Drive (SPEC.md §9.4, P13) e quando compare l'avviso
 * "nessun backup da più di 30 giorni".
 */
import { autoBackupDecision, isBackupOld, type AutoBackupInput } from '../auto';

const NOW = new Date('2026-12-07T10:00:00Z');

const BASE: AutoBackupInput = {
  connected: true,
  autoEnabled: true,
  hasData: true,
  lastDriveBackupAt: '2026-11-29T10:00:00Z', // 8 giorni fa
  fingerprintAtLastBackup: 'vecchia',
  currentFingerprint: 'nuova',
  wifiOnly: true,
  onWifi: true,
  now: NOW,
};

describe('backup automatico su Drive', () => {
  test('parte con Drive collegato, 7+ giorni, dati cambiati e Wi-Fi', () => {
    expect(autoBackupDecision(BASE)).toBe('parti');
  });

  test('esattamente 7 giorni bastano; 6 giorni e 23 ore no', () => {
    expect(autoBackupDecision({ ...BASE, lastDriveBackupAt: '2026-11-30T10:00:00Z' })).toBe('parti');
    expect(autoBackupDecision({ ...BASE, lastDriveBackupAt: '2026-11-30T11:00:00Z' })).toBe('troppo_presto');
  });

  test('ogni condizione mancante lo ferma', () => {
    expect(autoBackupDecision({ ...BASE, connected: false })).toBe('non_collegato');
    expect(autoBackupDecision({ ...BASE, autoEnabled: false })).toBe('disattivato');
    expect(autoBackupDecision({ ...BASE, hasData: false })).toBe('nessun_dato');
    expect(autoBackupDecision({ ...BASE, currentFingerprint: 'vecchia' })).toBe('nessuna_modifica');
    expect(autoBackupDecision({ ...BASE, onWifi: false })).toBe('serve_wifi');
  });

  test('senza "solo Wi-Fi" parte anche con i dati mobili', () => {
    expect(autoBackupDecision({ ...BASE, wifiOnly: false, onWifi: false })).toBe('parti');
  });

  test('mai fatto un backup su Drive: parte subito', () => {
    expect(autoBackupDecision({ ...BASE, lastDriveBackupAt: null, fingerprintAtLastBackup: null })).toBe('parti');
  });
});

describe('avviso "nessun backup da più di 30 giorni"', () => {
  test('conta dall’ultimo backup, oppure dalla fine del primo avvio', () => {
    expect(isBackupOld('2026-11-07T10:00:00Z', null, NOW)).toBe(true);
    expect(isBackupOld('2026-11-08T10:00:00Z', null, NOW)).toBe(false);
    expect(isBackupOld(null, '2026-10-01T10:00:00Z', NOW)).toBe(true);
    expect(isBackupOld(null, '2026-11-20T10:00:00Z', NOW)).toBe(false);
    expect(isBackupOld(null, null, NOW)).toBe(false);
  });
});
