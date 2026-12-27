/**
 * Quando parte il backup automatico su Drive (SPEC.md §9.4, P13) e quando compare l'avviso
 * "nessun backup da più di 30 giorni".
 */
import {
  autoBackupDecision,
  describeBackupMoment,
  isBackupOld,
  isBackupRecent,
  parseBackupFrequency,
  type AutoBackupInput,
} from '../auto';

const NOW = new Date('2026-12-07T10:00:00Z');

const BASE: AutoBackupInput = {
  connected: true,
  frequency: 'settimanale',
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
    expect(autoBackupDecision({ ...BASE, frequency: 'disattivato' })).toBe('disattivato');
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

describe('frequenza del backup automatico (P95)', () => {
  const local = (d: number, h: number) => new Date(2026, 11, d, h);
  const daily = (last: Date, now: Date) =>
    autoBackupDecision({ ...BASE, frequency: 'giornaliero', lastDriveBackupAt: last.toISOString(), now });

  test('giornaliero: una volta per giorno di calendario, anche se non sono passate 24 ore', () => {
    expect(daily(local(7, 8), local(7, 23))).toBe('troppo_presto');
    expect(daily(local(7, 23), local(8, 1))).toBe('parti');
    expect(daily(local(1, 10), local(8, 10))).toBe('parti');
  });

  test('mensile: 28 giorni', () => {
    const monthly = (lastDriveBackupAt: string) => autoBackupDecision({ ...BASE, frequency: 'mensile', lastDriveBackupAt });
    expect(monthly('2026-11-09T11:00:00Z')).toBe('troppo_presto');
    expect(monthly('2026-11-09T10:00:00Z')).toBe('parti');
  });

  test('con dati invariati non parte, qualunque sia la frequenza', () => {
    for (const frequency of ['giornaliero', 'settimanale', 'mensile'] as const) {
      const input = { ...BASE, frequency, lastDriveBackupAt: '2026-10-01T10:00:00Z', currentFingerprint: 'vecchia' };
      expect(autoBackupDecision(input)).toBe('nessuna_modifica');
    }
  });

  test('il vecchio interruttore: spento resta disattivato, acceso o mai toccato diventa settimanale', () => {
    expect(parseBackupFrequency(false)).toBe('disattivato');
    expect(parseBackupFrequency(true)).toBe('settimanale');
    expect(parseBackupFrequency(null)).toBe('settimanale');
    expect(parseBackupFrequency('ogni tanto')).toBe('settimanale');
    for (const value of ['disattivato', 'giornaliero', 'settimanale', 'mensile'] as const) {
      expect(parseBackupFrequency(value)).toBe(value);
    }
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

describe('backup prima dell\'aggiornamento (P64)', () => {
  const now = new Date(2026, 11, 14, 10, 30);
  const hoursAgo = (h: number) => new Date(now.getTime() - h * 3600_000).toISOString();

  it('recente se di meno di 24 ore fa', () => {
    expect(isBackupRecent(hoursAgo(1), now)).toBe(true);
    expect(isBackupRecent(hoursAgo(23.9), now)).toBe(true);
    expect(isBackupRecent(hoursAgo(24), now)).toBe(false);
    expect(isBackupRecent(hoursAgo(72), now)).toBe(false);
  });

  it('mai fatto, data non valida o nel futuro: non recente', () => {
    expect(isBackupRecent(null, now)).toBe(false);
    expect(isBackupRecent('non è una data', now)).toBe(false);
    expect(isBackupRecent(hoursAgo(-2), now)).toBe(false);
  });

  it('oggi, ieri o la data intera', () => {
    expect(describeBackupMoment(new Date(2026, 11, 14, 8, 5).toISOString(), now)).toBe('oggi alle 08:05');
    expect(describeBackupMoment(new Date(2026, 11, 13, 22, 10).toISOString(), now)).toBe('ieri alle 22:10');
    expect(describeBackupMoment(new Date(2026, 11, 2, 18, 30).toISOString(), now)).toBe('02/12/2026 alle 18:30');
    expect(describeBackupMoment(new Date(2026, 0, 1, 9, 0).toISOString(), new Date(2026, 0, 2, 0, 1))).toBe('ieri alle 09:00');
  });
});
