import {
  addErrorEntry,
  describeError,
  ERROR_LOG_MAX,
  ERROR_MESSAGE_MAX,
  errorHeadline,
  errorLogText,
  parseErrorLog,
  type ErrorEntry,
} from '../error-log';

const entry = (i: number, extra: Partial<ErrorEntry> = {}): ErrorEntry => ({
  at: new Date(2026, 11, 14, 10, i).toISOString(),
  appVersion: '1.4.0',
  screen: '/km',
  name: 'TypeError',
  message: `errore ${i}`,
  fatal: false,
  ...extra,
});

describe('registro degli errori (P65)', () => {
  it('tipo e messaggio da errori di ogni genere', () => {
    expect(describeError(new TypeError('x is undefined'))).toEqual({ name: 'TypeError', message: 'x is undefined' });
    expect(describeError('testo')).toEqual({ name: 'Errore', message: 'testo' });
    expect(describeError(null)).toEqual({ name: 'Errore', message: 'null' });
    expect(describeError(new Error('  a\n\n b  '))).toEqual({ name: 'Error', message: 'a b' });
    expect(describeError(new Error(''))).toEqual({ name: 'Error', message: '(nessun messaggio)' });
  });

  it('messaggio troppo lungo: accorciato', () => {
    const { message } = describeError(new Error('a'.repeat(1000)));
    expect(message).toHaveLength(ERROR_MESSAGE_MAX);
    expect(message.endsWith('…')).toBe(true);
  });

  it('il più recente in cima, al massimo 20', () => {
    let list: ErrorEntry[] = [];
    for (let i = 0; i < 25; i++) list = addErrorEntry(list, entry(i));
    expect(list).toHaveLength(ERROR_LOG_MAX);
    expect(list[0].message).toBe('errore 24');
    expect(list[19].message).toBe('errore 5');
  });

  it('file vuoto, rovinato o con voci sbagliate', () => {
    expect(parseErrorLog(null)).toEqual([]);
    expect(parseErrorLog('')).toEqual([]);
    expect(parseErrorLog('{non json')).toEqual([]);
    expect(parseErrorLog('{"a":1}')).toEqual([]);
    expect(parseErrorLog(JSON.stringify([entry(1), { at: 3 }, 'x', entry(2)]))).toEqual([entry(1), entry(2)]);
  });

  it('testo da allegare', () => {
    const text = errorLogText([entry(5, { fatal: true, screen: null })]);
    expect(text).toContain('1. 14/12/2026 10:05 · versione 1.4.0 · schermata non nota · app chiusa');
    expect(text).toContain('   TypeError: errore 5');
    expect(errorLogText([])).toContain('Nessun errore.');
    expect(errorHeadline(entry(7))).toBe('14/12/2026 10:07 · versione 1.4.0 · /km');
  });
});
