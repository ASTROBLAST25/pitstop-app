/**
 * Prove del formato CSV per Excel in italiano (SPEC.md §9.3, CA-23).
 */
import { strToU8 } from 'fflate';

import { csvBool, csvDate, csvEuro, csvField, csvInt, csvScaled, csvText, toCsv } from '../csv';

describe('formato CSV', () => {
  it('CA-23: BOM UTF-8, separatore ;, righe CR LF, decimali con la virgola, date gg/mm/aaaa', () => {
    const text = toCsv(['Data', 'Importo (€)', 'Note'], [[csvDate('2026-12-01'), csvEuro(2850), csvText('Città')]]);
    const bytes = strToU8(text);
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(text).toBe('﻿Data;Importo (€);Note\r\n01/12/2026;28,50;Città\r\n');
  });

  it('campi con ; virgolette o a capo tra virgolette', () => {
    expect(csvField('Officina Rossi')).toBe('Officina Rossi');
    expect(csvField('olio; filtri')).toBe('"olio; filtri"');
    expect(csvField('gomme "estive"')).toBe('"gomme ""estive"""');
    expect(csvField('riga 1\nriga 2')).toBe('"riga 1\nriga 2"');
    expect(toCsv(['A', 'B'], [['x;y', 'z']])).toBe('﻿A;B\r\n"x;y";z\r\n');
  });

  it('numeri senza punto delle migliaia', () => {
    expect(csvEuro(123_450)).toBe('1234,50');
    expect(csvEuro(5)).toBe('0,05');
    expect(csvEuro(null)).toBe('');
    expect(csvInt(193_000)).toBe('193000');
    expect(csvInt(null)).toBe('');
    expect(csvScaled(3512, 2)).toBe('35,12');
    expect(csvScaled(1789, 3)).toBe('1,789');
    expect(csvScaled(-250, 2)).toBe('-2,50');
    expect(csvScaled(7, 0)).toBe('7');
  });

  it('testi, date e sì/no', () => {
    expect(csvText(null)).toBe('');
    expect(csvText('')).toBe('');
    expect(csvText('=SOMMA(A1)')).toBe("'=SOMMA(A1)");
    expect(csvText('- cambio olio')).toBe("'- cambio olio");
    expect(csvText('Tagliando')).toBe('Tagliando');
    expect(csvDate(null)).toBe('');
    expect(csvBool(true)).toBe('sì');
    expect(csvBool(false)).toBe('no');
  });
});
