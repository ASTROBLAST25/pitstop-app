import { afterStatusLabel, planSummary, whenText } from '../due-text';
import { computePlanSchedule, planFeminine, statusLabel } from '../schedule';

test('accanto all\'etichetta «Scaduta» la parola non si ripete', () => {
  expect(afterStatusLabel(whenText('2026-12-10', '2026-12-22'))).toBe('da 12 giorni · 10/12/2026');
  expect(afterStatusLabel(whenText('2026-12-21', '2026-12-22', { feminine: true }))).toBe('da 1 giorno · 21/12/2026');
});

test('gli altri testi restano uguali', () => {
  for (const text of ['Filtro aria: scaduto da 5 giorni', 'km superati di 300', 'scade oggi', 'tra 9 giorni', 'scaduto']) {
    expect(afterStatusLabel(text)).toBe(text);
  }
});

describe('per primo quello che decide (P102)', () => {
  const TODAY = '2026-12-27';
  const rule = { intervalKm: 15_000, intervalMonths: 12 };
  const summary = (baseDate: string, baseKm: number, kmNow: number, kmPerDay: number | null, today = TODAY) =>
    planSummary(
      computePlanSchedule(rule, { date: baseDate, km: baseKm, source: 'manuale' }, { kmNow, last: { id: 'l', date: today, km: kmNow }, kmPerDay }, today),
      today,
    );

  test('i km arrivano prima della data', () => {
    expect(summary('2026-01-28', 100_000, 114_999, 40)).toBe('tra 1 km o tra 32 giorni · 28/01/2027');
  });
  test('la data arriva prima dei km', () => {
    expect(summary('2026-01-28', 100_000, 101_000, 10)).toBe('tra 32 giorni · 28/01/2027 o tra 14.000 km');
  });
  test('senza la media dei km decidono solo se sono vicini e la data no', () => {
    expect(summary('2026-06-27', 100_000, 114_500, null)).toBe('tra 500 km o tra 6 mesi · 27/06/2027');
    expect(summary('2026-06-27', 100_000, 101_000, null)).toBe('tra 6 mesi · 27/06/2027 o tra 14.000 km');
    expect(summary('2026-01-10', 100_000, 114_500, null)).toBe('tra 14 giorni · 10/01/2027 o tra 500 km');
  });
});

test('«Scaduta» per i lavori, «Scaduto» per il tagliando (P103)', () => {
  expect(statusLabel('scaduto', { feminine: planFeminine('parte') })).toBe('Scaduta');
  expect(statusLabel('scaduto', { feminine: planFeminine('ogni') })).toBe('Scaduta');
  expect(statusLabel('scaduto', { feminine: planFeminine('tagliando') })).toBe('Scaduto');
  // «Forse già raggiunto» non cambia.
  expect(statusLabel('probabile', { feminine: true })).toBe('Forse già raggiunto');
});
