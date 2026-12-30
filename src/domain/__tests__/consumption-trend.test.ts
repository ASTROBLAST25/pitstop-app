/**
 * Prove dell'andamento dei consumi (P111): punti del grafico, avviso e «Ho capito».
 */
import {
  consumptionPoints,
  consumptionRange,
  consumptionTrend,
  countedFulls,
  dismissalDate,
  formatConsumptionIn,
  fullsInPeriod,
  showTrendAtHome,
  trendTexts,
} from '../consumption-trend';
import type { ConsumptionEntry, FuelKind } from '../fuel';

/** Pieni ogni 500 km: per ognuno la data e i litri (l). Il primo è solo il punto di partenza. */
function fulls(list: readonly (readonly [string, number])[], fuel: FuelKind = 'benzina'): ConsumptionEntry[] {
  return list.map(([date, liters], i) => ({
    id: `${fuel}-${date}`,
    date,
    km: 10_000 + i * 500,
    fuel,
    litersCl: liters * 100,
    isFull: true,
    missedPrevious: false,
    createdAt: '2026-12-01T10:00:00.000Z',
  }));
}

const START = ['2025-01-10', 30] as const;
/** Un anno a 30 l ogni 500 km (6,0 l/100 km). */
const YEAR = [START, ...['02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12'].map((m) => [`2025-${m}-10`, 30] as const)];
const TODAY = '2026-12-28';

test('«su N pieni» dice quando qualche pieno non conta', () => {
  const list = fulls([START, ['2026-02-10', 30], ['2026-03-10', 30]]);
  expect(fullsInPeriod(list, 'benzina', 'tutto', TODAY)).toBe(3);
  expect(fullsInPeriod(list, 'benzina', 'anno', TODAY)).toBe(2);
  expect(fullsInPeriod([...list, { ...list[1], id: 'p', isFull: false }], 'benzina', 'tutto', TODAY)).toBe(3);
  expect(fullsInPeriod(list, 'gpl', 'tutto', TODAY)).toBe(0);
  expect(countedFulls(2, 2)).toBe('su 2 pieni');
  expect(countedFulls(1, 1)).toBe('su 1 pieno');
  expect(countedFulls(2, 3)).toMatch(/^su 2 dei 3 pieni: dall'altro il consumo/);
  expect(countedFulls(2, 4)).toMatch(/^su 2 dei 4 pieni: dagli altri il consumo/);
});

describe('avviso «Consumi più del solito»', () => {
  test('da +15% esatto compare, sotto no', () => {
    const at = (liters: number) =>
      consumptionTrend(fulls([...YEAR, ['2026-01-10', liters], ['2026-02-10', liters], ['2026-03-10', liters]]), 'benzina', '2026-03-11');
    expect(at(34.5)).toMatchObject({ high: true, morePercent: 15 });
    expect(at(34.4)).toMatchObject({ high: false });
    expect(at(25)).toMatchObject({ high: false, morePercent: -17 });
  });

  test("confronta con gli stessi mesi dell'anno prima, se ci sono almeno 3 pieni", () => {
    // Inverno 2025 a 36 l, estate a 30: l'inverno 2026 a 36 l è normale.
    const winter = [
      ['2024-12-20', 36], ['2025-01-10', 36], ['2025-01-25', 36], ['2025-02-10', 36], ['2025-02-25', 36],
      ['2025-05-10', 30], ['2025-06-10', 30], ['2025-07-10', 30], ['2025-08-10', 30], ['2025-09-10', 30],
      ['2026-01-10', 36], ['2026-01-25', 36], ['2026-02-10', 36],
    ] as const;
    expect(consumptionTrend(fulls(winter), 'diesel', '2026-02-11')).toBeNull(); // altro carburante
    expect(consumptionTrend(fulls(winter), 'benzina', '2026-02-11')).toMatchObject({ basis: 'stessi_mesi', morePercent: 0, high: false });
  });

  test("altrimenti con i 12 mesi prima", () => {
    const list = fulls([...YEAR.slice(3), ['2026-01-10', 36], ['2026-02-10', 36], ['2026-03-10', 36]]);
    const trend = consumptionTrend(list, 'benzina', '2026-03-11');
    expect(trend).toMatchObject({ basis: 'dodici_mesi', morePercent: 20, high: true });
    expect(trendTexts(trend!)).toEqual({ recent: 'Negli ultimi 3 pieni: 13,9 km/l', usual: 'Nei 12 mesi prima: 16,7 km/l' });
  });

  test('niente avviso con pochi pieni, pieni vecchi, auto a GPL o «altro»', () => {
    const high = [...YEAR, ['2026-01-10', 40], ['2026-02-10', 40], ['2026-03-10', 40]] as const;
    expect(consumptionTrend([], 'benzina', TODAY)).toBeNull();
    expect(consumptionTrend(fulls(high.slice(-6)), 'benzina', '2026-03-11')).toBeNull(); // 2 tratti prima
    expect(consumptionTrend(fulls(high), 'benzina', '2026-03-11')?.high).toBe(true);
    expect(consumptionTrend(fulls(high), 'benzina', '2027-01-11')).toBeNull();
    expect(consumptionTrend(fulls(high, 'gpl'), 'benzina_gpl', '2026-03-11')).toBeNull();
    expect(consumptionTrend(fulls(high), 'benzina_gpl', '2026-03-11')).toBeNull();
    expect(consumptionTrend(fulls(high), 'altro', '2026-03-11')).toBeNull();
  });

  test("un'auto passata da GPL a benzina: i tratti con il GPL in mezzo non contano", () => {
    // 500 km con 13 l di benzina, perché quasi tutti a gas; poi solo benzina, 30 l.
    const list = fulls([...YEAR.map(([d]) => [d, 13] as const), ['2026-01-10', 30], ['2026-02-10', 30], ['2026-03-10', 30]]);
    expect(consumptionTrend(list, 'benzina', '2026-03-11')?.high).toBe(true); // senza GPL sarebbe un aumento vero
    const gas = YEAR.map(([d], i) => ({ ...fulls([[d.replace(/10$/, '20'), 30]], 'gpl')[0], km: 10_200 + i * 500 }));
    expect(consumptionTrend([...list, ...gas], 'benzina', '2026-03-11')).toBeNull();
  });

  test('un tratto impossibile (errore nei dati) non conta', () => {
    const list = fulls([...YEAR, ['2026-01-10', 30], ['2026-02-10', 30], ['2026-02-20', 1], ['2026-03-10', 30]]);
    expect(consumptionTrend(list, 'benzina', '2026-03-11')).toMatchObject({ morePercent: 0 });
  });
});

describe('«Ho capito» nella Home', () => {
  const high = [...YEAR, ['2026-01-10', 36], ['2026-02-10', 36], ['2026-03-10', 36]] as const;
  const show = (list: readonly (readonly [string, number])[], dismissed: string | null) =>
    showTrendAtHome(fulls(list), 'benzina', dismissed, list[list.length - 1][0]);

  test('sparisce e non torna finché il consumo resta alto', () => {
    expect(show(high, null)).toBe(true);
    const day = dismissalDate(fulls(high), 'benzina');
    expect(day).toBe('2026-03-10');
    expect(show(high, day)).toBe(false);
    expect(show([...high, ['2026-04-10', 36]], day)).toBe(false);
  });

  test('torna se il consumo rientra nella norma e poi risale', () => {
    const normal = [...high, ['2026-04-10', 30], ['2026-05-10', 30], ['2026-06-10', 30]] as const;
    expect(show(normal, '2026-03-10')).toBe(false);
    expect(show([...normal, ['2026-07-10', 40], ['2026-08-10', 40], ['2026-09-10', 40]], '2026-03-10')).toBe(true);
  });

  test('se il consumo non è alto non c\'è niente da mostrare', () => {
    expect(show(YEAR, null)).toBe(false);
    expect(dismissalDate([], 'benzina')).toBeNull();
  });
});

describe('grafico dei consumi', () => {
  test('un punto per tratto, nel periodo e per il carburante scelto', () => {
    const list = [...fulls([...YEAR, ['2026-03-10', 25]]), ...fulls([['2026-03-11', 30], ['2026-03-12', 20]], 'gpl')];
    expect(consumptionPoints(list, 'benzina', 'anno', TODAY).map((p) => p.date)).toEqual(['2026-03-10']);
    expect(consumptionPoints(list, 'benzina', 'tutto', TODAY)).toHaveLength(12);
    expect(consumptionPoints(list, 'gpl', 'tutto', TODAY).map((p) => p.id)).toEqual(['gpl-2026-03-12']);
  });

  test('le due misure e la scala', () => {
    const c = { distanceKm: 600, litersCl: 3500 };
    expect(formatConsumptionIn(c, 'km_l')).toBe('17,1 km/l');
    expect(formatConsumptionIn(c, 'l_100')).toBe('5,8 l/100 km');
    const { lo, hi } = consumptionRange([171, 171]);
    expect([lo, hi]).toEqual([165, 177]);
  });
});
