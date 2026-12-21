/**
 * Prove del confronto con l'anno prima nei Costi (v1.6, SPEC.md P79).
 */
import {
  compareWithPreviousYear,
  comparisonCutoff,
  formatComparison,
  formatComparisonBase,
  type CostCategory,
  type CostEntry,
} from '../costs';

let counter = 0;
function entry(date: string, category: CostCategory, cents: number): CostEntry {
  counter += 1;
  return { source: 'intervento', id: `e${counter}`, vehicleId: 'v1', date, category, cents, label: `voce ${counter}` };
}

describe('comparisonCutoff', () => {
  it("per l'anno di oggi si ferma a oggi, per gli altri anni conta l'anno intero", () => {
    expect(comparisonCutoff(2026, '2026-06-15')).toBe('06-15');
    expect(comparisonCutoff(2025, '2026-06-15')).toBeNull();
  });
});

describe('compareWithPreviousYear', () => {
  it("anno in corso: stesso periodo dell'anno prima (le spese dopo oggi non contano)", () => {
    const entries = [
      entry('2026-03-01', 'carburante', 50_000),
      entry('2025-02-01', 'carburante', 40_000),
      entry('2025-06-15', 'carburante', 10_000), // stesso giorno: conta
      entry('2025-06-16', 'carburante', 99_000), // dopo: non conta
    ];
    const { total } = compareWithPreviousYear(entries, 2026, '2026-06-15');
    expect(total).toEqual({ previousYear: 2025, currentCents: 50_000, previousCents: 50_000, percent: 0, samePeriod: true });
    expect(formatComparison(total!)).toBe('= come il 2025');
    expect(formatComparisonBase(total!)).toBe('stesso periodo del 2025: 500 €');
  });

  it("anno passato: anno intero contro anno intero", () => {
    const entries = [entry('2025-12-31', 'gomme', 88_000), entry('2024-12-31', 'gomme', 100_000)];
    const { total } = compareWithPreviousYear(entries, 2025, '2026-06-15');
    expect(total?.percent).toBe(-12);
    expect(total?.samePeriod).toBe(false);
    expect(formatComparison(total!)).toBe('▼ 12% in meno del 2024');
    expect(formatComparisonBase(total!)).toBe('2024: 1.000 €');
  });

  it('spesa in aumento', () => {
    const { total } = compareWithPreviousYear(
      [entry('2025-05-01', 'bollo', 10_800), entry('2024-05-01', 'bollo', 10_000)],
      2025,
      '2026-01-10',
    );
    expect(formatComparison(total!)).toBe('▲ 8% in più del 2024');
  });

  it('da almeno il doppio in su dice quante volte', () => {
    const c = (percent: number) => formatComparison({ percent, previousYear: 2025 });
    expect(c(99)).toBe('▲ 99% in più del 2025');
    expect(c(100)).toBe('▲ 2 volte il 2025');
    expect(c(150)).toBe('▲ 2,5 volte il 2025');
    expect(c(888)).toBe('▲ 9,9 volte il 2025');
    expect(c(8878)).toBe('▲ 90 volte il 2025');
    expect(c(149900)).toBe('▲ 1.500 volte il 2025');
    expect(c(-95)).toBe('▼ 95% in meno del 2025');
  });

  it("senza spese l'anno prima non c'è confronto", () => {
    const { total, byCategory } = compareWithPreviousYear([entry('2026-01-05', 'gomme', 5_000)], 2026, '2026-06-01');
    expect(total).toBeNull();
    expect(byCategory.size).toBe(0);
  });

  it("per gruppo: solo i gruppi che c'erano anche l'anno prima", () => {
    const entries = [
      entry('2025-04-01', 'carburante', 30_000),
      entry('2025-05-01', 'gomme', 20_000),
      entry('2024-04-01', 'carburante', 60_000),
      entry('2024-04-02', 'tagliando', 25_000), // non c'è nel 2025: nessuna riga
    ];
    const { byCategory, total } = compareWithPreviousYear(entries, 2025, '2026-01-01');
    expect(byCategory.get('carburante')?.percent).toBe(-50);
    expect(byCategory.has('gomme')).toBe(false);
    expect(byCategory.has('tagliando')).toBe(false);
    expect(total?.percent).toBe(Math.round(((50_000 - 85_000) * 100) / 85_000));
  });

  it('il 29/02 vale come il 28/02 dell\'anno prima', () => {
    const entries = [
      entry('2028-02-29', 'carburante', 10_000),
      entry('2027-02-28', 'carburante', 10_000),
      entry('2027-03-01', 'carburante', 50_000), // dopo il periodo
    ];
    const { total } = compareWithPreviousYear(entries, 2028, '2028-02-29');
    expect(total?.previousCents).toBe(10_000);
    expect(total?.currentCents).toBe(10_000);
  });

  it('le voci senza importo non contano', () => {
    const { total } = compareWithPreviousYear([entry('2026-01-01', 'gomme', 1000), entry('2025-01-01', 'gomme', 0)], 2026, '2026-12-31');
    expect(total).toBeNull();
  });
});
