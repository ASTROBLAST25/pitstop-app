/**
 * Test: storico dei km (SPEC.md §4.2, «Storico dei km»): km per mese e per anno, letture
 * «Da controllare» e letture del grafico. Dati inventati.
 */
import type { Reading } from '../odometer';
import { chartReadings, kmByMonth, kmByYear, MAX_CHART_POINTS, readingsToCheck } from '../odometer-history';

const r = (id: string, date: string, km: number): Reading => ({ id, date, km });

describe('kmByMonth', () => {
  it('senza almeno due letture non stima niente', () => {
    expect(kmByMonth([])).toEqual([]);
    expect(kmByMonth([r('a', '2026-03-10', 1000)])).toEqual([]);
  });

  it('due letture nello stesso mese: tutti i km in quel mese', () => {
    expect(kmByMonth([r('a', '2026-03-01', 1000), r('b', '2026-03-31', 1600)])).toEqual([{ month: '2026-03', km: 600 }]);
  });

  it('divide i km tra i mesi in parti uguali per giorno', () => {
    // Dal 31/01 al 02/03: 30 giorni (28 di febbraio, 2 di marzo), 300 km → 10 km al giorno.
    expect(kmByMonth([r('a', '2026-01-31', 1000), r('b', '2026-03-02', 1300)])).toEqual([
      { month: '2026-01', km: 0 },
      { month: '2026-02', km: 280 },
      { month: '2026-03', km: 20 },
    ]);
  });

  it('attraversa il cambio d\'anno', () => {
    // Dal 21/12/2025 al 10/01/2026: 20 giorni, 10 a dicembre e 10 a gennaio.
    const months = kmByMonth([r('a', '2025-12-21', 5000), r('b', '2026-01-10', 5400)]);
    expect(months).toEqual([
      { month: '2025-12', km: 200 },
      { month: '2026-01', km: 200 },
    ]);
  });

  it('i mesi senza km tra due letture valgono 0 e ci sono lo stesso', () => {
    const months = kmByMonth([r('a', '2026-01-15', 1000), r('b', '2026-01-20', 1100), r('c', '2026-04-10', 1100)]);
    expect(months.map((m) => m.month)).toEqual(['2026-01', '2026-02', '2026-03', '2026-04']);
    expect(months.map((m) => m.km)).toEqual([100, 0, 0, 0]);
  });

  it('due letture lo stesso giorno: la differenza va in quel mese', () => {
    expect(kmByMonth([r('a', '2026-05-04', 2000), r('b', '2026-05-04', 2050)])).toEqual([{ month: '2026-05', km: 50 }]);
  });

  it('km che scendono: quel tratto vale 0 e i km non si contano due volte', () => {
    const months = kmByMonth([
      r('a', '2026-01-01', 10000),
      r('b', '2026-01-31', 11000),
      r('c', '2026-02-10', 10500), // sbagliata
      r('d', '2026-02-28', 11200),
    ]);
    expect(months).toEqual([
      { month: '2026-01', km: 1000 },
      { month: '2026-02', km: 200 },
    ]);
  });

  it('la somma dei mesi è uguale ai km totali, anche con gli arrotondamenti', () => {
    const readings = [r('a', '2026-01-01', 0), r('b', '2026-04-01', 1000), r('c', '2026-07-15', 1001), r('d', '2026-11-30', 3333)];
    const total = kmByMonth(readings).reduce((sum, m) => sum + m.km, 0);
    expect(total).toBe(3333);
  });

  it("non stima oltre l'ultima lettura (mese in corso a metà)", () => {
    const months = kmByMonth([r('a', '2026-11-30', 1000), r('b', '2026-12-10', 1100)]);
    expect(months).toEqual([
      { month: '2026-11', km: 0 },
      { month: '2026-12', km: 100 },
    ]);
  });
});

describe('kmByYear', () => {
  it("raggruppa per anno, dal più recente, con i mesi dal più recente", () => {
    const years = kmByYear([r('a', '2025-12-21', 5000), r('b', '2026-01-10', 5400), r('c', '2026-02-10', 5710)]);
    expect(years.map((y) => [y.year, y.km])).toEqual([
      ['2026', 510],
      ['2025', 200],
    ]);
    expect(years[0].months.map((m) => m.month)).toEqual(['2026-02', '2026-01']);
  });

  it('senza letture: nessun anno', () => {
    expect(kmByYear([])).toEqual([]);
  });
});

describe('readingsToCheck', () => {
  it("un salto confermato dall'utente non è da controllare e diventa il riferimento (P86)", () => {
    const list = [r('a', '2026-01-01', 10000), { ...r('b', '2026-01-02', 14100), confirmed: true }, r('c', '2026-01-03', 14150)];
    expect(readingsToCheck(list).size).toBe(0);
    expect(kmByMonth(list)).toEqual([{ month: '2026-01', km: 4150 }]);
    // La conferma vale per il salto, non per una lettura più bassa di una precedente.
    expect([...readingsToCheck([r('a', '2026-01-01', 10000), { ...r('b', '2026-01-02', 9000), confirmed: true }]).keys()]).toEqual(['b']);
  });

  it('le letture normali non sono da controllare', () => {
    expect(readingsToCheck([r('a', '2026-01-01', 1000), r('b', '2026-02-01', 2000)]).size).toBe(0);
  });

  it('segna una lettura più bassa di una precedente, con il motivo', () => {
    const flags = readingsToCheck([r('a', '2026-01-01', 10000), r('b', '2026-01-31', 11000), r('c', '2026-02-10', 10500)]);
    expect([...flags.keys()]).toEqual(['c']);
    expect(flags.get('c')).toBe('più bassa della lettura del 31/01/2026');
  });

  it('dopo una lettura sbagliata le successive giuste non sono segnate', () => {
    const flags = readingsToCheck([r('a', '2026-01-01', 10000), r('b', '2026-01-10', 9000), r('c', '2026-01-20', 10300)]);
    expect([...flags.keys()]).toEqual(['b']);
  });

  it('la lettura giusta dopo una troppo bassa non sembra un salto', () => {
    // 40.000 è sbagliata; 57.900 cinque giorni dopo è giusta rispetto a 57.700.
    const flags = readingsToCheck([r('a', '2026-10-15', 57700), r('b', '2026-10-20', 40000), r('c', '2026-10-25', 57900)]);
    expect([...flags.keys()]).toEqual(['b']);
  });

  it('una lettura troppo alta è un salto, e le letture giuste dopo non sono segnate', () => {
    const readings = [r('a', '2026-10-01', 58000), r('b', '2026-10-02', 99000), r('c', '2026-10-10', 58300), r('d', '2026-10-20', 58600)];
    const flags = readingsToCheck(readings);
    expect([...flags.keys()]).toEqual(['b']);
    // E i km di ottobre non si azzerano: contano 58.000 → 58.600.
    expect(kmByMonth(readings)).toEqual([{ month: '2026-10', km: 600 }]);
  });

  it('segna un salto oltre 1.500 km al giorno', () => {
    const flags = readingsToCheck([r('a', '2026-01-01', 10000), r('b', '2026-01-03', 14000)]);
    expect(flags.get('b')).toBe('2.000 km al giorno dal 01/01/2026');
  });

  it('stesso giorno: il salto si conta su un giorno', () => {
    const flags = readingsToCheck([r('a', '2026-01-01', 10000), r('b', '2026-01-01', 10400), r('c', '2026-01-01', 12000)]);
    expect([...flags.keys()]).toEqual(['c']);
  });
});

describe('chartReadings', () => {
  const today = '2026-12-20';
  const readings = [r('a', '2025-01-10', 1000), r('b', '2026-03-01', 5000), r('c', '2026-07-01', 7000), r('d', '2026-12-01', 9000)];

  it('tutto: tutte le letture in ordine di data', () => {
    expect(chartReadings([...readings].reverse(), 'tutto', today).map((x) => x.id)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('ultimo anno e ultimi 6 mesi', () => {
    expect(chartReadings(readings, 'anno', today).map((x) => x.id)).toEqual(['b', 'c', 'd']);
    expect(chartReadings(readings, 'sei_mesi', today).map((x) => x.id)).toEqual(['c', 'd']);
  });

  it('periodo con meno di due letture', () => {
    expect(chartReadings([r('a', '2024-01-01', 1000), r('b', '2026-12-01', 2000)], 'sei_mesi', today)).toHaveLength(1);
  });

  it('con troppe letture ne tiene al massimo una parte, ma sempre la prima, l\'ultima e quelle da controllare', () => {
    const many = Array.from({ length: 500 }, (_, i) => r(`x${i}`, `2026-01-01`, 1000 + i));
    const shown = chartReadings(many, 'tutto', today, new Set(['x7']));
    expect(shown.length).toBeLessThanOrEqual(MAX_CHART_POINTS + 2);
    expect(shown[0].id).toBe('x0');
    expect(shown[shown.length - 1].id).toBe('x499');
    expect(shown.some((x) => x.id === 'x7')).toBe(true);
  });
});
