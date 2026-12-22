import { afterStatusLabel, whenText } from '../due-text';

test('accanto all\'etichetta «Scaduta» la parola non si ripete', () => {
  expect(afterStatusLabel(whenText('2026-12-10', '2026-12-22'))).toBe('da 12 giorni · 10/12/2026');
  expect(afterStatusLabel(whenText('2026-12-21', '2026-12-22', { feminine: true }))).toBe('da 1 giorno · 21/12/2026');
});

test('gli altri testi restano uguali', () => {
  for (const text of ['Filtro aria: scaduto da 5 giorni', 'km superati di 300', 'scade oggi', 'tra 9 giorni', 'scaduto']) {
    expect(afterStatusLabel(text)).toBe(text);
  }
});
