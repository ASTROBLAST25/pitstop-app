/**
 * Prove del riepilogo dei costi (SPEC.md §7.7, S11, P18, CA-19, M-20).
 */
import {
  adminCostCategory,
  categoryEntries,
  chartLastYear,
  clampYear,
  costCategoryLabel,
  COST_CATEGORIES,
  costYearRange,
  formatEuroRounded,
  formatPercent,
  fuelCostLabel,
  percentTenths,
  serviceCostCategory,
  yearCosts,
  yearTotals,
  type CostCategory,
  type CostEntry,
} from '../costs';
import { formatEuro } from '../format';

let counter = 0;
function entry(date: string, category: CostCategory, cents: number, source: CostEntry['source'] = 'intervento'): CostEntry {
  counter += 1;
  return { source, id: `e${counter}`, vehicleId: 'v1', date, category, cents, label: `voce ${counter}` };
}

/** Esempio G: anno 2026, più qualche voce in altri anni che non deve contare. */
const EXAMPLE_G: CostEntry[] = [
  // Carburante 1.200,00 € in più rifornimenti
  entry('2026-01-15', 'carburante', 40_000, 'rifornimento'),
  entry('2026-05-10', 'carburante', 45_000, 'rifornimento'),
  entry('2026-11-30', 'carburante', 35_000, 'rifornimento'),
  entry('2026-03-01', 'assicurazione', 41_000, 'scadenza'),
  entry('2026-10-12', 'gomme', 32_000),
  entry('2026-06-20', 'tagliando', 28_000),
  entry('2026-02-28', 'bollo', 15_200, 'scadenza'),
  // Altri anni
  entry('2025-12-31', 'tagliando', 25_000),
  entry('2027-01-01', 'bollo', 15_200, 'scadenza'),
];

describe('riepilogo dei costi', () => {
  it('CA-19: esempio G', () => {
    const summary = yearCosts(EXAMPLE_G, 2026);
    expect(formatEuro(summary.totalCents)).toBe('2.362,00\u00A0€');
    expect(summary.count).toBe(7);
    expect(
      summary.categories.map((c) => [costCategoryLabel(c.category), formatEuro(c.cents), formatPercent(c.percentTenths)]),
    ).toEqual([
      ['Carburante', '1.200,00\u00A0€', '50,8 %'],
      ['Assicurazione', '410,00\u00A0€', '17,4 %'],
      ['Gomme', '320,00\u00A0€', '13,5 %'],
      ['Tagliando', '280,00\u00A0€', '11,9 %'],
      ['Bollo', '152,00\u00A0€', '6,4 %'],
    ]);
    expect(summary.categories[0].count).toBe(3);
  });

  it('M-20: il totale è la somma delle voci, e le categorie lo ricompongono', () => {
    for (const year of [2025, 2026, 2027]) {
      const summary = yearCosts(EXAMPLE_G, year);
      const manual = EXAMPLE_G.filter((e) => e.date.startsWith(String(year))).reduce((s, e) => s + e.cents, 0);
      expect(summary.totalCents).toBe(manual);
      expect(summary.categories.reduce((s, c) => s + c.cents, 0)).toBe(manual);
    }
  });

  it('anno senza spese: totale zero, nessuna categoria', () => {
    expect(yearCosts(EXAMPLE_G, 2020)).toEqual({ year: 2020, totalCents: 0, count: 0, categories: [] });
  });

  it('le voci a zero non contano', () => {
    const summary = yearCosts([entry('2026-04-01', 'freni', 0), entry('2026-04-02', 'freni', 5_000)], 2026);
    expect(summary.count).toBe(1);
    expect(summary.categories).toEqual([{ category: 'freni', cents: 5_000, count: 1, percentTenths: 1000 }]);
  });

  it("a parità di importo vale l'ordine fisso delle categorie", () => {
    const summary = yearCosts(
      [entry('2026-01-01', 'altro', 10_000), entry('2026-01-02', 'tagliando', 10_000), entry('2026-01-03', 'bollo', 10_000, 'scadenza')],
      2026,
    );
    expect(summary.categories.map((c) => c.category)).toEqual(['bollo', 'tagliando', 'altro']);
  });

  it('totali degli ultimi 5 anni, dal più vecchio', () => {
    expect(yearTotals(EXAMPLE_G, 2026)).toEqual([
      { year: 2022, cents: 0 },
      { year: 2023, cents: 0 },
      { year: 2024, cents: 0 },
      { year: 2025, cents: 25_000 },
      { year: 2026, cents: 236_200 },
    ]);
    expect(yearTotals(EXAMPLE_G, 2027, 2)).toEqual([
      { year: 2026, cents: 236_200 },
      { year: 2027, cents: 15_200 },
    ]);
  });

  it('anni consultabili e limiti delle frecce', () => {
    expect(costYearRange(EXAMPLE_G, 2026)).toEqual({ first: 2025, last: 2027 });
    expect(costYearRange([], 2026)).toEqual({ first: 2026, last: 2026 });
    expect(costYearRange([entry('2019-05-05', 'freni', 0)], 2026)).toEqual({ first: 2026, last: 2026 });
    expect(clampYear(2018, { first: 2020, last: 2026 })).toBe(2020);
    expect(clampYear(2030, { first: 2020, last: 2026 })).toBe(2026);
    expect(clampYear(2023, { first: 2020, last: 2026 })).toBe(2023);
  });

  it('il grafico dei 5 anni finisce con l\'ultimo anno consultabile', () => {
    const range = { first: 2018, last: 2026 };
    // Anni tra gli ultimi 5: le colonne restano 2022–2026.
    expect(chartLastYear(2026, range)).toBe(2026);
    expect(chartLastYear(2025, range)).toBe(2026);
    expect(chartLastYear(2022, range)).toBe(2026);
    // Anno più vecchio, scelto con le frecce: il grafico finisce con quello.
    expect(chartLastYear(2021, range)).toBe(2021);
    expect(chartLastYear(2018, range)).toBe(2018);
    // Spese con data futura: il grafico arriva fino a quell'anno.
    expect(chartLastYear(2026, { first: 2025, last: 2027 })).toBe(2027);
    // Un solo anno con spese.
    expect(chartLastYear(2026, { first: 2026, last: 2026 })).toBe(2026);
    expect(chartLastYear(2026, range, 2)).toBe(2026);
    expect(chartLastYear(2024, range, 2)).toBe(2024);
  });

  it('voci di una categoria, dalla più recente', () => {
    const list = categoryEntries(EXAMPLE_G, 2026, 'carburante');
    expect(list.map((e) => e.date)).toEqual(['2026-11-30', '2026-05-10', '2026-01-15']);
    expect(categoryEntries(EXAMPLE_G, 2026, 'freni')).toEqual([]);
  });

  it('categorie delle scadenze e degli interventi', () => {
    expect(adminCostCategory('assicurazione')).toBe('assicurazione');
    expect(adminCostCategory('bollo')).toBe('bollo');
    expect(adminCostCategory('revisione')).toBe('revisione');
    expect(adminCostCategory('serbatoio_gpl')).toBe('impianto_gpl');
    expect(adminCostCategory('altro')).toBe('altro');
    expect(serviceCostCategory('gomme')).toBe('gomme');
    expect(serviceCostCategory('categoria-futura')).toBe('altro');
    expect(new Set(COST_CATEGORIES).size).toBe(COST_CATEGORIES.length);
    expect(costCategoryLabel('impianto_gpl')).toBe('Impianto GPL');
    expect(costCategoryLabel('revisione')).toBe('Revisione');
  });

  it('formati', () => {
    expect(percentTenths(120_000, 236_200)).toBe(508);
    expect(percentTenths(5, 0)).toBe(0);
    expect(formatPercent(508)).toBe('50,8 %');
    expect(formatPercent(1000)).toBe('100,0 %');
    expect(formatPercent(4)).toBe('0,4 %');
    expect(formatEuroRounded(123_450)).toBe('1.235 €');
    expect(formatEuroRounded(0)).toBe('0 €');
    expect(fuelCostLabel('gpl', 3512)).toBe('GPL · 35,12 l');
  });
});

test('revisione e collaudo registrati come intervento: in «Revisione» e in «Impianto GPL» (P82)', () => {
  expect(serviceCostCategory('revisione')).toBe('revisione');
  expect(serviceCostCategory('serbatoio_gpl')).toBe('impianto_gpl');
  expect(adminCostCategory('revisione')).toBe('revisione');
});
