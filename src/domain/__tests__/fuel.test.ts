/**
 * Prove dei rifornimenti e dei consumi (SPEC.md §7.6, CA-17, CA-18).
 */
import {
  compareFuelEntries,
  consumptionNote,
  consumptionSegments,
  defaultFuel,
  formatConsumption,
  formatLiters,
  formatPricePerLiter,
  fuelKindsFor,
  fuelLogEnabled,
  fuelSummary,
  newestFuelYear,
  spentSplit,
  groupFuelByYear,
  inLastTwelveMonths,
  missingConsumptionReason,
  isSuspiciousPrice,
  oddConsumption,
  oddConsumptionText,
  parseLitersInput,
  totalConsumption,
  validateFuelDraft,
  yearConsumption,
  type ConsumptionEntry,
  type FuelDraft,
  type FuelKind,
  priceRange,
} from '../fuel';

let counter = 0;

/** Rifornimento di prova: [data, km, litri in cl, pieno?, "ho saltato"?]. */
function entry(
  date: string,
  km: number,
  litersCl: number,
  options: { fuel?: FuelKind; full?: boolean; missed?: boolean; id?: string; totalCents?: number } = {},
): ConsumptionEntry & { totalCents: number } {
  counter += 1;
  return {
    id: options.id ?? `f${String(counter).padStart(3, '0')}`,
    date,
    km,
    fuel: options.fuel ?? 'gpl',
    litersCl,
    isFull: options.full ?? true,
    missedPrevious: options.missed ?? false,
    createdAt: `2026-12-08T10:00:${String(counter % 60).padStart(2, '0')}.000Z`,
    totalCents: options.totalCents ?? Math.round(litersCl * 0.8),
  };
}

/** Esempio F della SPEC (GPL). */
const EXAMPLE_F = [
  entry('2026-10-01', 190000, 3000, { id: 'a' }),
  entry('2026-10-10', 190250, 1500, { id: 'b', full: false }),
  entry('2026-10-20', 190600, 2000, { id: 'c' }),
  entry('2026-11-01', 191200, 2500, { id: 'd', missed: true }),
];

describe('CA-17: consumi, esempio F', () => {
  const segments = consumptionSegments(EXAMPLE_F);

  it('un solo tratto: 600 km con 35 litri (parziale incluso)', () => {
    expect(segments).toEqual([
      { fuel: 'gpl', fromId: 'a', toId: 'c', endDate: '2026-10-20', distanceKm: 600, litersCl: 3500 },
    ]);
  });

  it('17,1 km/l · 5,8 l/100 km', () => {
    expect(formatConsumption(segments[0])).toBe('17,1 km/l · 5,8 l/100 km');
  });

  it('il pieno con "ho saltato" non ha consumo, ma la catena riparte da lì', () => {
    const next = consumptionSegments([...EXAMPLE_F, entry('2026-11-20', 191800, 3000, { id: 'e' })]);
    expect(next.map((s) => [s.fromId, s.toId, s.distanceKm, s.litersCl])).toEqual([
      ['a', 'c', 600, 3500],
      ['d', 'e', 600, 3000],
    ]);
  });
});

describe('CA-18: bifuel, serie separate', () => {
  it('la benzina non cambia i tratti GPL; la benzina con del GPL in mezzo non dà un consumo (P113)', () => {
    const petrol = [
      entry('2026-10-05', 190100, 1000, { fuel: 'benzina', id: 'p1' }),
      entry('2026-10-15', 190400, 500, { fuel: 'benzina', full: false, id: 'p2' }),
      entry('2026-10-25', 190700, 800, { fuel: 'benzina', id: 'p3' }),
    ];
    const gplOnly = consumptionSegments(EXAMPLE_F);
    const petrolOnly = consumptionSegments(petrol);
    const mixed = consumptionSegments([...petrol, ...EXAMPLE_F]);
    expect(mixed.filter((s) => s.fuel === 'gpl')).toEqual(gplOnly);
    expect(mixed.filter((s) => s.fuel === 'benzina')).toEqual([]);
    expect(petrolOnly).toEqual([
      { fuel: 'benzina', fromId: 'p1', toId: 'p3', endDate: '2026-10-25', distanceKm: 600, litersCl: 1300 },
    ]);
  });
});

describe('casi particolari dei consumi', () => {
  it('i parziali prima del primo pieno non contano', () => {
    const s = consumptionSegments([
      entry('2026-01-01', 1000, 1000, { full: false, id: 'x' }),
      entry('2026-01-10', 1300, 3000, { id: 'y' }),
      entry('2026-01-20', 1600, 2000, { id: 'z' }),
    ]);
    expect(s.map((t) => [t.fromId, t.toId, t.litersCl])).toEqual([['y', 'z', 2000]]);
  });

  it('i parziali dopo l\'ultimo pieno aspettano il pieno successivo', () => {
    const s = consumptionSegments([
      entry('2026-01-01', 1000, 3000, { id: 'y' }),
      entry('2026-01-10', 1300, 1000, { full: false, id: 'z' }),
    ]);
    expect(s).toEqual([]);
  });

  it('un parziale con "ho saltato" interrompe la catena fino al pieno dopo', () => {
    const s = consumptionSegments([
      entry('2026-01-01', 1000, 3000, { id: 'a1' }),
      entry('2026-01-10', 1300, 1000, { full: false, missed: true, id: 'a2' }),
      entry('2026-01-20', 1600, 2000, { id: 'a3' }),
      entry('2026-01-30', 1900, 2500, { id: 'a4' }),
    ]);
    expect(s.map((t) => [t.fromId, t.toId])).toEqual([['a3', 'a4']]);
  });

  it('un tratto con distanza ≤ 0 viene ignorato e la catena riparte dal pieno di arrivo', () => {
    const s = consumptionSegments([
      entry('2026-01-01', 1000, 3000, { id: 'k1' }),
      entry('2026-01-01', 1000, 500, { id: 'k2' }),
      entry('2026-01-20', 1400, 2000, { id: 'k3' }),
    ]);
    expect(s.map((t) => [t.fromId, t.toId, t.distanceKm])).toEqual([['k2', 'k3', 400]]);
  });

  it('ordine: data, poi km, poi momento dell\'inserimento', () => {
    const later = { ...entry('2026-02-01', 500, 100), createdAt: '2026-02-01T10:00:00.000Z', id: 'b' };
    const earlier = { ...entry('2026-02-01', 500, 100), createdAt: '2026-02-01T09:00:00.000Z', id: 'z' };
    const lowerKm = entry('2026-02-01', 400, 100, { id: 'y' });
    const before = entry('2026-01-31', 900, 100, { id: 'x' });
    expect([later, earlier, lowerKm, before].sort(compareFuelEntries).map((e) => e.id)).toEqual(['x', 'y', 'z', 'b']);
  });
});

describe('medie di un periodo', () => {
  it('somma delle distanze ÷ somma dei litri, non la media delle medie', () => {
    const c = totalConsumption([
      { fuel: 'gpl', fromId: 'a', toId: 'b', endDate: '2026-01-01', distanceKm: 100, litersCl: 1000 },
      { fuel: 'gpl', fromId: 'b', toId: 'c', endDate: '2026-02-01', distanceKm: 300, litersCl: 2000 },
    ]);
    expect(c).toEqual({ distanceKm: 400, litersCl: 3000 });
    // 400 / 30 = 13,3 km/l (la media delle medie sarebbe 12,5)
    expect(formatConsumption(c!)).toBe('13,3 km/l · 7,5 l/100 km');
    expect(totalConsumption([])).toBeNull();
  });

  it("medie dell'anno: tratti che finiscono nell'anno, per carburante", () => {
    const segments = consumptionSegments([
      entry('2025-12-20', 189000, 3000, { id: 'y1' }),
      entry('2026-01-05', 189500, 3000, { id: 'y2' }),
      ...EXAMPLE_F,
      entry('2026-03-01', 100, 1000, { fuel: 'benzina', id: 'b1' }),
      entry('2026-04-01', 300, 1000, { fuel: 'benzina', id: 'b2' }),
    ]);
    expect(yearConsumption(segments, '2026')).toEqual([
      { fuel: 'benzina', consumption: { distanceKm: 200, litersCl: 1000 } },
      // y1→y2 (500 km, 30 l), y2→a (500 km, 30 l), a→c (600 km, 35 l)
      { fuel: 'gpl', consumption: { distanceKm: 1600, litersCl: 9500 } },
    ]);
    expect(yearConsumption(segments, '2025')).toEqual([]);
  });

  it('ultimi 12 mesi: da un anno fa (escluso) a oggi (compreso)', () => {
    expect(inLastTwelveMonths('2025-12-08', '2026-12-08')).toBe(false);
    expect(inLastTwelveMonths('2025-12-09', '2026-12-08')).toBe(true);
    expect(inLastTwelveMonths('2026-12-08', '2026-12-08')).toBe(true);
    expect(inLastTwelveMonths('2026-12-09', '2026-12-08')).toBe(false);
  });

  it('riepilogo: medie per carburante dei tratti che finiscono nel periodo, spesa e litri', () => {
    // Tratto o1→o2 finito a novembre 2025: fuori. Tratto o2→a (750 km, 30 l) finito il 01/10/2026: dentro,
    // anche se è iniziato prima del periodo.
    const list = [
      entry('2025-10-01', 188500, 3000, { id: 'o1', totalCents: 2400 }),
      entry('2025-11-01', 189250, 2800, { id: 'o2', totalCents: 2300 }),
      ...EXAMPLE_F,
    ];
    const summary = fuelSummary(list, 'benzina_gpl', '2026-12-08');
    expect(summary.perFuel.map((p) => p.fuel)).toEqual(['gpl', 'benzina']);
    expect(summary.perFuel[0].consumption).toEqual({ distanceKm: 1350, litersCl: 6500 });
    expect(summary.perFuel[0].note).toContain('Indicativo');
    expect(summary.perFuel[1].consumption).toBeNull();
    // Spesa e litri: solo i rifornimenti degli ultimi 12 mesi.
    expect(summary.count).toBe(4);
    expect(summary.litersCl).toBe(9000);
    expect(summary.spentCents).toBe(EXAMPLE_F.reduce((s, e) => s + e.totalCents, 0));
  });

  it('riepilogo di un veicolo a diesel con un vecchio rifornimento a benzina', () => {
    const list = [entry('2026-06-01', 1000, 3000, { fuel: 'benzina' }), entry('2026-07-01', 1500, 3000, { fuel: 'diesel' })];
    expect(fuelSummary(list, 'diesel', '2026-12-08').perFuel.map((p) => p.fuel)).toEqual(['diesel', 'benzina']);
  });
});

describe('carburanti del veicolo', () => {
  it.each([
    ['benzina', ['benzina']],
    ['diesel', ['diesel']],
    ['benzina_gpl', ['gpl', 'benzina']],
    ['altro', []],
  ] as const)('%s → %j', (type, kinds) => {
    expect(fuelKindsFor(type)).toEqual(kinds);
    expect(fuelLogEnabled(type)).toBe(kinds.length > 0);
  });

  it('carburante proposto: per le bifuel sempre il GPL, altrimenti quello del veicolo', () => {
    expect(defaultFuel('benzina_gpl')).toBe('gpl');
    expect(defaultFuel('benzina')).toBe('benzina');
    expect(defaultFuel('diesel')).toBe('diesel');
    expect(defaultFuel('altro')).toBeNull();
  });

  it('nota solo per le bifuel', () => {
    const note = (type: 'benzina' | 'benzina_gpl', list: ConsumptionEntry[], fuel: FuelKind) =>
      consumptionNote(type, list, consumptionSegments(list).filter((s) => s.fuel === fuel));
    const petrol = [entry('2026-02-01', 2000, 3000, { fuel: 'benzina' }), entry('2026-03-01', 2500, 3000, { fuel: 'benzina' })];
    const gasBefore = [entry('2026-01-01', 1000, 3000), entry('2026-01-10', 1400, 3000), ...petrol];
    const gasAfter = [...petrol, entry('2026-04-01', 3000, 3000), entry('2026-05-01', 3400, 3000)];
    expect(note('benzina', petrol, 'benzina')).toBeNull();
    expect(note('benzina_gpl', gasBefore, 'gpl')).toBe("Indicativo: se hai fatto km a benzina, in realtà l'auto consuma di più.");
    expect(note('benzina_gpl', gasBefore, 'benzina')).toBe('Indicativo: una parte dei km può essere stata fatta a GPL.');
    expect(note('benzina_gpl', gasAfter, 'benzina')).toBeNull(); // prima di montare l'impianto
    expect(note('benzina', gasBefore, 'benzina')).toBeNull(); // impianto tolto
    expect(note('benzina', gasBefore, 'gpl')).toContain('Indicativo');
    expect(note('benzina_gpl', [], 'gpl')).toBeNull();
  });
});

describe('litri e prezzo', () => {
  it.each([
    ['35', 3500],
    ['35,5', 3550],
    ['35.50', 3550],
    [' 35,12 l', 3512],
    ['35,125', 3513],
    ['35,124', 3512],
    ['0,01', 1],
    ['0', 0],
  ])('"%s" → %i cl', (text, cl) => {
    expect(parseLitersInput(text)).toBe(cl);
  });

  it.each(['', 'abc', '35,1234', '35,5,5', '1.234,5', '-5', '12345'])('"%s" non è valido', (text) => {
    expect(parseLitersInput(text)).toBeNull();
  });

  it('formati', () => {
    expect(formatLiters(3512)).toBe('35,12 l');
    expect(formatLiters(5)).toBe('0,05 l');
    expect(formatPricePerLiter(5000, 2795)).toBe('1,789 €/l');
    expect(formatPricePerLiter(4000, 5000)).toBe('0,800 €/l');
  });

  it('prezzo insolito fuori da 0,30–4,00 €/l', () => {
    expect(isSuspiciousPrice(5000, 2795)).toBe(false);
    expect(isSuspiciousPrice(5000, 500)).toBe(true); // 10 €/l: litri sbagliati
    expect(isSuspiciousPrice(500, 3000)).toBe(true); // 0,17 €/l
    expect(isSuspiciousPrice(1200, 4000)).toBe(false); // 0,30 €/l
    expect(isSuspiciousPrice(16000, 4000)).toBe(false); // 4,00 €/l
  });
});

describe('modulo del rifornimento', () => {
  const ok: FuelDraft = {
    date: '2026-12-08',
    kmText: '193.500',
    fuel: 'gpl',
    litersText: '35,12',
    totalText: '28,50',
    isFull: true,
    missedPrevious: false,
    station: '  Q8 via Roma ',
    notes: '',
  };
  const options = { today: '2026-12-08', allowedFuels: ['gpl', 'benzina'] as FuelKind[] };

  it('valori validi', () => {
    expect(validateFuelDraft(ok, options)).toEqual({
      ok: true,
      value: {
        date: '2026-12-08',
        km: 193500,
        fuel: 'gpl',
        litersCl: 3512,
        totalCents: 2850,
        isFull: true,
        missedPrevious: false,
        station: 'Q8 via Roma',
        notes: null,
      },
    });
  });

  it('campi obbligatori', () => {
    const r = validateFuelDraft({ ...ok, date: null, kmText: '', fuel: null, litersText: '', totalText: '' }, options);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errors).sort()).toEqual(['date', 'fuel', 'kmText', 'litersText', 'totalText']);
  });

  it.each([
    [{ date: '2026-12-09' }, 'date'],
    [{ kmText: '19x' }, 'kmText'],
    [{ fuel: 'diesel' as const }, 'fuel'],
    [{ litersText: '0' }, 'litersText'],
    [{ litersText: '151' }, 'litersText'],
    [{ totalText: '0' }, 'totalText'],
    [{ totalText: '1.000,01' }, 'totalText'],
    [{ station: 'x'.repeat(61) }, 'station'],
  ])('%j → errore in %s', (change, field) => {
    const r = validateFuelDraft({ ...ok, ...change }, options);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errors)).toEqual([field]);
  });
});

describe('sezioni per anno', () => {
  it('dal più recente, con la spesa dell\'anno', () => {
    const sections = groupFuelByYear([
      { date: '2026-03-01', totalCents: 100 },
      { date: '2026-01-01', totalCents: 200 },
      { date: '2025-12-01', totalCents: 50 },
    ]);
    expect(sections.map((s) => [s.year, s.totalCents, s.data.length])).toEqual([
      ['2026', 300, 2],
      ['2025', 50, 1],
    ]);
  });
});

describe('consumo impossibile (P102)', () => {
  const list = [entry('2026-11-01', 10_000, 4000, { id: 'p1', fuel: 'benzina' }), entry('2026-11-20', 10_600, 4000, { id: 'p2', fuel: 'benzina' })];
  const odd = (e: ConsumptionEntry, existing: ConsumptionEntry[] = list) => oddConsumption(existing, e, 'benzina');

  it('chiede solo fuori da 3-50 km/l', () => {
    expect(odd(entry('2026-12-01', 11_200, 4000, { fuel: 'benzina' }))).toBeNull();
    expect(odd(entry('2026-12-01', 12_600, 4000, { fuel: 'benzina' }))).toBeNull(); // 50 giusti
    expect(odd(entry('2026-12-01', 10_720, 4000, { fuel: 'benzina' }))).toBeNull(); // 3 giusti
    expect(odd(entry('2026-12-01', 10_700, 4000, { fuel: 'benzina' }))?.distanceKm).toBe(100);
    expect(odd(entry('2026-12-01', 13_000, 4000, { fuel: 'benzina' }))?.distanceKm).toBe(2400);
  });
  it('un parziale, il primo pieno o «ho saltato» non danno un consumo', () => {
    expect(odd(entry('2026-12-01', 20_000, 100, { fuel: 'benzina', full: false }))).toBeNull();
    expect(odd(entry('2026-12-01', 20_000, 100, { fuel: 'benzina', missed: true }))).toBeNull();
    expect(odd(entry('2026-12-01', 20_000, 100, { fuel: 'benzina' }), [])).toBeNull();
  });
  it('vale anche per uno inserito in mezzo, che cambia il tratto dopo', () => {
    // 595 km con 40 l prima, poi 5 km con 40 l.
    expect(odd(entry('2026-11-19', 10_595, 4000, { fuel: 'benzina' }))).toMatchObject({ toId: 'p2', distanceKm: 5 });
  });
  it('modificando solo le note di uno già strano non si chiede di nuovo', () => {
    const strange = entry('2026-12-01', 20_000, 100, { id: 'p3', fuel: 'benzina' });
    expect(odd({ ...strange }, [...list, strange])).toBeNull();
    expect(odd({ ...strange, litersCl: 200 }, [...list, strange])).toMatchObject({ toId: 'p3', litersCl: 200 });
  });
  it('la benzina di un\'auto a GPL non conta, il GPL sì', () => {
    expect(oddConsumption(list, entry('2026-12-01', 20_000, 4000, { fuel: 'benzina' }), 'benzina_gpl')).toBeNull();
    const gpl = [entry('2026-11-01', 10_000, 3000, { fuel: 'gpl' })];
    expect(oddConsumption(gpl, entry('2026-12-01', 20_000, 3000, { fuel: 'gpl' }), 'benzina_gpl')).not.toBeNull();
  });
  it('GPL: con della benzina in mezzo i troppi km sono spiegati, i pochi no (P113)', () => {
    const start = entry('2026-11-01', 10_000, 3000, { id: 'g1' });
    const petrol = (date: string, km: number) => entry(date, km, 3000, { fuel: 'benzina' });
    const long = entry('2026-12-01', 12_000, 3500);
    expect(oddConsumption([start], long, 'benzina_gpl')?.distanceKm).toBe(2000);
    expect(oddConsumption([start, petrol('2026-11-10', 10_800)], long, 'benzina_gpl')).toBeNull();
    expect(oddConsumption([petrol('2026-11-01', 10_000), start], long, 'benzina_gpl')).toBeNull(); // stessa sosta
    expect(oddConsumption([start, petrol('2026-12-01', 12_000)], long, 'benzina_gpl')).not.toBeNull(); // messa all'arrivo
    const short = entry('2026-12-01', 10_050, 3500);
    expect(oddConsumption([start, petrol('2026-11-10', 10_020)], short, 'benzina_gpl')?.distanceKm).toBe(50);
  });
  it('il testo dice i numeri, e «ho saltato» solo se i km sono troppi', () => {
    const base = { fuel: 'benzina', fromId: 'a', toId: 'b', endDate: '2026-12-01' } as const;
    expect(oddConsumptionText({ ...base, distanceKm: 776, litersCl: 100 })).toBe(
      "Tra un pieno e l'altro sarebbero 776 km con 1,00 l, cioè 776,0 km/l: un consumo insolito. Controlla km e litri. " +
        'Se ti sei dimenticato di registrare un rifornimento, spunta «Ho saltato un rifornimento prima di questo».',
    );
    expect(oddConsumptionText({ ...base, fuel: 'gpl', distanceKm: 2000, litersCl: 3500 })).toContain(
      'Controlla km e litri. Se hai viaggiato molto a benzina, sono giusti. Se ti sei',
    );
    expect(oddConsumptionText({ ...base, distanceKm: 5, litersCl: 4000 })).toBe(
      "Tra un pieno e l'altro sarebbero 5 km con 40,00 l, cioè 0,1 km/l: un consumo insolito. Controlla km e litri.",
    );
  });
});

describe('scala del grafico del prezzo (P103)', () => {
  test('un po\' d\'aria sopra e sotto', () => {
    const { lo, hi } = priceRange([1700, 1800]);
    expect(lo).toBeCloseTo(1690);
    expect(hi).toBeCloseTo(1810);
  });

  test('con un prezzo quasi nullo non scende sotto zero', () => {
    expect(priceRange([0, 1800]).lo).toBe(0);
    expect(priceRange([0]).lo).toBe(0);
  });
});

describe('missingConsumptionReason (P104)', () => {
  const list = [
    entry('2026-01-01', 1000, 1000, { id: 'p0', full: false }),
    entry('2026-01-02', 1100, 3000, { id: 'primo' }),
    entry('2026-01-03', 1200, 1000, { id: 'parziale', full: false }),
    entry('2026-01-04', 1500, 3000, { id: 'ok' }),
    entry('2026-01-05', 1500, 3000, { id: 'kmUguali' }),
    entry('2026-01-06', 1800, 3000, { id: 'saltato', missed: true }),
    entry('2026-01-07', 1900, 1000, { id: 'saltatoParziale', full: false, missed: true }),
    entry('2026-01-08', 2000, 3000, { id: 'riparte' }),
    entry('2026-01-09', 2100, 3000, { id: 'altroCarburante', fuel: 'benzina' }),
  ];
  it.each([
    ['p0', 'Prima serve un pieno'],
    ['primo', 'Primo pieno: punto di partenza'],
    ['parziale', 'Si conta nel prossimo pieno'],
    ['ok', null],
    ['kmUguali', 'Km non oltre il pieno precedente'],
    ['saltato', 'Dopo un rifornimento saltato'],
    ['saltatoParziale', 'Dopo un rifornimento saltato'],
    ['riparte', 'Riparte da questo pieno'],
    ['altroCarburante', 'Primo pieno: punto di partenza'],
    ['assente', null],
  ])('%s', (id, reason) => {
    expect(missingConsumptionReason(list, id)).toBe(reason);
  });

  it('un parziale che non sarà mai contato non promette il prossimo pieno', () => {
    for (const closing of [
      entry('2026-02-03', 1500, 3000, { id: 'fine', missed: true }),
      entry('2026-02-03', 900, 3000, { id: 'fine' }),
    ]) {
      const chain = [entry('2026-02-01', 1000, 3000, { id: 'a' }), entry('2026-02-02', 1200, 1000, { id: 'b', full: false }), closing];
      expect(missingConsumptionReason(chain, 'b')).toBe('Non entra nel consumo');
    }
    const open = [entry('2026-03-01', 1000, 3000, { id: 'a' }), entry('2026-03-02', 1200, 1000, { id: 'b', full: false })];
    expect(missingConsumptionReason(open, 'b')).toBe('Si conta nel prossimo pieno');
  });

  it('il motivo c è solo quando il consumo manca', () => {
    const conConsumo = new Set(consumptionSegments(list).map((s) => s.toId));
    for (const e of list) expect(missingConsumptionReason(list, e.id) === null).toBe(conConsumo.has(e.id));
  });
});

describe('spesa divisa e anno aperto (P117)', () => {
  const bought = (fuel: FuelKind, totalCents: number) => ({ fuel, totalCents });
  const plain = (text: string | null) => text?.replace(/\s/g, ' ');

  it('divide la spesa tra GPL e benzina, il GPL per primo', () => {
    const list = [bought('benzina', 5000), bought('gpl', 3000), bought('benzina', 1000), bought('gpl', 98000)];
    expect(plain(spentSplit(list))).toBe('GPL 1.010,00 € · Benzina 60,00 €');
  });

  it('non divide con un carburante solo, senza GPL o senza rifornimenti', () => {
    expect(spentSplit([bought('gpl', 3000), bought('gpl', 1000)])).toBeNull();
    expect(spentSplit([bought('benzina', 3000)])).toBeNull();
    expect(spentSplit([bought('benzina', 3000), bought('diesel', 1000)])).toBeNull();
    expect(spentSplit([])).toBeNull();
  });

  it('nel riepilogo conta solo gli ultimi 12 mesi', () => {
    const recent = entry('2026-10-01', 1000, 3000, { fuel: 'gpl', totalCents: 2000 });
    const old = entry('2024-10-01', 500, 1000, { fuel: 'benzina', totalCents: 1800 });
    expect(fuelSummary([old, recent], 'benzina_gpl', '2026-12-08').spentSplit).toBeNull();
    const petrol = entry('2026-11-01', 1500, 1000, { fuel: 'benzina', totalCents: 1800 });
    expect(plain(fuelSummary([recent, petrol], 'benzina_gpl', '2026-12-08').spentSplit)).toBe(
      'GPL 20,00 € · Benzina 18,00 €',
    );
  });

  it('trova l’anno più recente con rifornimenti', () => {
    expect(newestFuelYear([{ date: '2025-03-01' }, { date: '2026-01-02' }, { date: '2024-12-31' }])).toBe('2026');
    expect(newestFuelYear([{ date: '2025-03-01' }])).toBe('2025');
    expect(newestFuelYear([])).toBeNull();
  });
});
