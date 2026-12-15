/**
 * Avviso di nuova versione da GitHub (v1.2, SPEC.md P59): lettura della Release, versioni,
 * "una volta al giorno" e "Non ora" per 7 giorni.
 */
import {
  canReuseDownload,
  formatMegabytes,
  notesFromBody,
  parseLatestRelease,
  parsePendingUpdate,
  shortVersion,
  shouldCheckToday,
  shouldOffer,
  snoozeFor,
  versionFromTag,
  type LatestRelease,
} from '../update';

const APK = 'https://github.com/ASTROBLAST25/pitstop-app/releases/download/v1.3/PitStop-v1.3.apk';

function release(over: Record<string, unknown> = {}) {
  return {
    tag_name: 'v1.3',
    draft: false,
    prerelease: false,
    body: 'PitStop 1.3 per Android.\n\n## Novità\n- **Tutorial** al primo avvio\n- Foto dell\'auto\n\n## Come installarla\n1. Scarica',
    assets: [
      { name: 'note.txt', browser_download_url: 'https://github.com/x/note.txt', size: 10 },
      { name: 'PitStop-v1.3.apk', browser_download_url: APK, size: 40_000_000 },
    ],
    ...over,
  };
}

describe('versioni', () => {
  test('dal tag della Release', () => {
    expect(versionFromTag('v1.3')).toBe('1.3.0');
    expect(versionFromTag('1.2.1')).toBe('1.2.1');
    expect(versionFromTag('v2')).toBe('2.0.0');
    expect(versionFromTag('prova')).toBeNull();
    expect(versionFromTag('v1.3-beta')).toBeNull();
  });

  test('versione corta per l\'utente', () => {
    expect(shortVersion('1.3.0')).toBe('1.3');
    expect(shortVersion('1.3.1')).toBe('1.3.1');
  });
});

describe('Release di GitHub', () => {
  test('versione, file .apk, peso e novità', () => {
    expect(parseLatestRelease(release())).toEqual({
      version: '1.3.0',
      apkUrl: APK,
      apkBytes: 40_000_000,
      notes: ['Tutorial al primo avvio', "Foto dell'auto"],
    });
  });

  test('senza file .apk, con un link fuori da GitHub, bozza o prova: niente', () => {
    expect(parseLatestRelease(release({ assets: [] }))).toBeNull();
    expect(parseLatestRelease(release({ assets: [{ name: 'a.apk', browser_download_url: 'https://altro.sito/a.apk', size: 1 }] }))).toBeNull();
    expect(parseLatestRelease(release({ draft: true }))).toBeNull();
    expect(parseLatestRelease(release({ prerelease: true }))).toBeNull();
    expect(parseLatestRelease(release({ tag_name: 'ultima' }))).toBeNull();
    expect(parseLatestRelease(null)).toBeNull();
    expect(parseLatestRelease('errore')).toBeNull();
  });

  test('senza la sezione "Novità" le novità sono vuote; al massimo 6 righe', () => {
    expect(notesFromBody('PitStop 1.1 per Android.\n## Come installarla\n1. Scarica')).toEqual([]);
    const many = ['## Novità', ...Array.from({ length: 9 }, (_, i) => `- voce ${i + 1}`)].join('\n');
    expect(notesFromBody(many)).toHaveLength(6);
    expect(notesFromBody('### novità\r\n* una\r\n\r\n* due')).toEqual(['una', 'due']);
  });
});

describe('quando proporre l\'aggiornamento', () => {
  const latest = parseLatestRelease(release()) as LatestRelease;
  const today = '2026-12-14';

  test('una volta al giorno', () => {
    expect(shouldCheckToday(null, today)).toBe(true);
    expect(shouldCheckToday('2026-12-13', today)).toBe(true);
    expect(shouldCheckToday(today, today)).toBe(false);
  });

  test('solo se più nuova di quella installata', () => {
    expect(shouldOffer(latest, '1.2.0', null, today)).toBe(true);
    expect(shouldOffer(latest, '1.3.0', null, today)).toBe(false);
    expect(shouldOffer(latest, '1.4.0', null, today)).toBe(false);
    expect(shouldOffer(null, '1.2.0', null, today)).toBe(false);
  });

  test('"Non ora": la stessa versione torna dopo 7 giorni; una versione più nuova subito', () => {
    const snooze = snoozeFor('1.3.0', today);
    expect(snooze).toEqual({ version: '1.3.0', until: '2026-12-21' });
    expect(shouldOffer(latest, '1.2.0', snooze, '2026-12-20')).toBe(false);
    expect(shouldOffer(latest, '1.2.0', snooze, '2026-12-21')).toBe(true);
    const newer = { ...latest, version: '1.4.0' };
    expect(shouldOffer(newer, '1.2.0', snooze, '2026-12-15')).toBe(true);
  });

  test('"Cerca aggiornamenti" non guarda il rimando', () => {
    expect(shouldOffer(latest, '1.2.0', snoozeFor('1.3.0', today), today, true)).toBe(true);
  });

  test('peso del file', () => {
    expect(formatMegabytes(40_000_000)).toBe('38,1 MB');
  });
});

describe('aggiornamento avviato e non ancora installato (P71)', () => {
  const pending: LatestRelease = { version: '1.4.0', apkUrl: APK, apkBytes: 39_112_095, notes: ['Foto dell\'auto'] };

  test('si rilegge dalle impostazioni solo se è valido', () => {
    expect(parsePendingUpdate(pending)).toEqual(pending);
    expect(parsePendingUpdate(null)).toBeNull();
    expect(parsePendingUpdate('1.4.0')).toBeNull();
    expect(parsePendingUpdate({ ...pending, version: 'nuova' })).toBeNull();
    expect(parsePendingUpdate({ ...pending, apkUrl: 'https://esempio.it/PitStop.apk' })).toBeNull();
    expect(parsePendingUpdate({ ...pending, apkBytes: 'tanti', notes: [3, 'ok'] })).toEqual({ ...pending, apkBytes: 0, notes: ['ok'] });
  });

  test('il file già scaricato si riusa solo se è della stessa versione e completo', () => {
    expect(canReuseDownload(pending, pending, 39_112_095)).toBe(true);
    expect(canReuseDownload(pending, pending, 20_000_000)).toBe(false); // scaricamento interrotto
    expect(canReuseDownload(pending, { ...pending, version: '1.5.0' }, 39_112_095)).toBe(false);
    expect(canReuseDownload(null, pending, 39_112_095)).toBe(false);
    expect(canReuseDownload(pending, { ...pending, apkBytes: 0 }, 0)).toBe(false); // peso sconosciuto
    expect(canReuseDownload(pending, pending, null)).toBe(false);
  });
});
