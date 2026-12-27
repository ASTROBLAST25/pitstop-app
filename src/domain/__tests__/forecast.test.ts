/** «Spesa prevista» (P91): date nel periodo, prezzi, carburante e totale. */
import {
  adminNext,
  buildForecast,
  deadlinePrice,
  forecastEnd,
  forecastWhen,
  fuelForecast,
  occurrences,
  planNext,
  planPrice,
  tagliandoPrice,
  missingText,
  type ForecastSource,
  type PricedService,
} from '../forecast';

const TODAY = '2026-12-26';
const END = '2027-12-25';

const source = (over: Partial<ForecastSource> = {}): ForecastSource => ({
  id: 'a',
  vehicleId: 'v',
  cents: 10_000,
  first: { state: 'futura', date: '2027-03-01', estimated: false },
  next: () => null,
  nextEstimated: false,
  ...over,
});

const dates = (s: ForecastSource, end = END) => occurrences(s, TODAY, end).map((i) => `${i.state} ${i.date}`);

describe('periodo', () => {
  it('12 mesi da oggi, o fino al 31 dicembre', () => {
    expect(forecastEnd('mesi12', TODAY)).toBe(END);
    expect(forecastEnd('anno', TODAY)).toBe('2026-12-31');
  });
});

describe('quante volte cade una voce', () => {
  it('una scadenza annuale in scadenza oggi conta una volta sola', () => {
    expect(dates(source({ first: { state: 'futura', date: TODAY, estimated: false }, next: adminNext('bollo', 12) }))).toEqual([`futura ${TODAY}`]);
  });

  it("l'assicurazione ogni 6 mesi conta due volte", () => {
    const s = source({ first: { state: 'futura', date: '2027-01-10', estimated: false }, next: adminNext('assicurazione', 6) });
    expect(dates(s)).toEqual(['futura 2027-01-10', 'futura 2027-07-10']);
  });

  it('il bollo scaduto conta insieme al prossimo', () => {
    const s = source({ first: { state: 'scaduta', date: '2026-11-30', estimated: false }, next: adminNext('bollo', 12) });
    expect(dates(s)).toEqual(['scaduta 2026-11-30', 'futura 2027-11-30']);
    expect(dates(s, '2026-12-31')).toEqual(['scaduta 2026-11-30']);
  });

  it('scaduta da anni: la scaduta una volta sola, poi le date da oggi in avanti', () => {
    const s = source({ first: { state: 'scaduta', date: '2022-01-31', estimated: false }, next: adminNext('bollo', 12) });
    expect(dates(s)).toEqual(['scaduta 2022-01-31', 'futura 2027-01-31']);
  });

  it('dopo una revisione scaduta la prossima è tra due anni', () => {
    const s = source({ first: { state: 'scaduta', date: '2026-10-31', estimated: false }, next: adminNext('revisione', 24) });
    expect(dates(s)).toEqual(['scaduta 2026-10-31']);
  });

  it('una scadenza che non si ripete conta una volta', () => {
    expect(dates(source({ next: adminNext('altro', null) }))).toEqual(['futura 2027-03-01']);
  });

  it('fuori dal periodo o senza una data non conta', () => {
    expect(dates(source({ first: { state: 'futura', date: '2027-12-26', estimated: false } }))).toEqual([]);
    expect(dates(source({ first: { state: 'futura', date: null, estimated: false } }))).toEqual([]);
  });

  it('un lavoro scaduto a km non ha una data, nemmeno se quella a tempo è più avanti', () => {
    const next = planNext({ intervalKm: 15_000, intervalMonths: 12 }, 60);
    expect(dates(source({ first: { state: 'scaduta', date: '2027-06-01', estimated: false }, next }))).toEqual(['scaduta null', 'futura 2027-09-02']);
    expect(dates(source({ first: { state: 'scaduta', date: null, estimated: false }, next }))[0]).toBe('scaduta null');
  });
});

describe('la volta dopo di un lavoro', () => {
  it('vale quello che arriva prima tra km e mesi', () => {
    expect(planNext({ intervalKm: 15_000, intervalMonths: 12 }, 100)('x', '2027-01-01')).toBe('2027-05-31');
    expect(planNext({ intervalKm: 15_000, intervalMonths: 12 }, 10)('x', '2027-01-01')).toBe('2028-01-01');
  });
  it('solo a km e senza media, o con una media quasi zero, non si sa', () => {
    expect(planNext({ intervalKm: 15_000, intervalMonths: null }, null)('x', '2027-01-01')).toBeNull();
    expect(planNext({ intervalKm: 15_000, intervalMonths: null }, 0.001)('x', '2027-01-01')).toBeNull();
  });
});

const service = (over: Partial<PricedService>): PricedService => ({
  date: '2026-01-01',
  category: 'freni',
  title: 'Pastiglie freni',
  cents: 9_000,
  plans: [{ id: 'past', name: 'Pastiglie freni', category: 'freni' }],
  ...over,
});

describe('prezzo di un lavoro a sé', () => {
  it("è l'ultimo pagato", () => {
    expect(planPrice('past', [service({}), service({ date: '2026-06-01', cents: 11_000 }), service({ date: '2025-01-01', cents: 5_000 })])).toBe(11_000);
  });
  it('un intervento con altri lavori non conta: vale quello di prima, o non si sa', () => {
    const mixed = service({ date: '2026-06-01', cents: 40_000, title: 'Pastiglie freni + Batteria' });
    const twoPlans = service({ date: '2026-07-01', cents: 40_000, title: 'Freni', plans: [{ id: 'past', name: 'Pastiglie freni', category: 'freni' }, { id: 'disc', name: 'Dischi freni', category: 'freni' }] });
    expect(planPrice('past', [service({}), mixed, twoPlans])).toBe(9_000);
    expect(planPrice('past', [mixed, twoPlans])).toBeNull();
  });
  it('un lavoro con « + » nel nome resta un lavoro solo', () => {
    expect(planPrice('x', [service({ title: 'Olio + filtri', plans: [{ id: 'x', name: 'Olio + filtri', category: 'olio_filtri' }] })])).toBe(9_000);
  });
});

describe('prezzo del tagliando', () => {
  const head = { id: 'tagl', name: 'Tagliando', category: 'tagliando' };
  const oil = { id: 'olio', name: 'Olio motore', category: 'olio_filtri' };
  const pads = { id: 'past', name: 'Pastiglie freni', category: 'freni' };
  const members = new Set(['olio', 'past']);
  const t = (over: Partial<PricedService>) => service({ category: 'tagliando', title: 'Tagliando', cents: 20_000, plans: [head, oil], ...over });

  it('vale anche con i suoi pezzi nel titolo', () => {
    expect(tagliandoPrice('tagl', members, [t({ title: 'Tagliando + Pastiglie freni', plans: [head, oil, pads] })])).toBe(20_000);
  });
  it('con tre pezzi dei freni nel titolo c\'è solo «Freni»: il prezzo resta', () => {
    const brakes = ['Pastiglie freni', 'Dischi freni', 'Liquido freni'].map((name, i) => ({ id: `f${i}`, name, category: 'freni' }));
    const all = new Set([...members, 'f0', 'f1', 'f2']);
    const s = t({ title: 'Tagliando + Freni', plans: [head, oil, ...brakes], cents: 40_000 });
    expect(tagliandoPrice('tagl', all, [s])).toBe(40_000);
    // «Freni» spuntato senza i suoi pezzi, o un altro lavoro insieme: il prezzo non è solo del tagliando.
    expect(tagliandoPrice('tagl', all, [{ ...s, plans: [head, oil] }])).toBeNull();
    expect(tagliandoPrice('tagl', all, [{ ...s, title: 'Tagliando + Freni + Carrozzeria e vetri' }])).toBeNull();
  });
  it('con altri lavori insieme si usa quello pulito di prima', () => {
    const extra = t({ date: '2026-08-01', cents: 90_000, title: 'Tagliando + Carrozzeria e vetri' });
    const belt = t({ date: '2026-09-01', cents: 70_000, title: 'Tagliando + Cinghia', plans: [head, { id: 'cinghia', name: 'Cinghia', category: 'olio_filtri' }] });
    expect(tagliandoPrice('tagl', members, [t({}), extra, belt])).toBe(20_000);
    expect(tagliandoPrice('tagl', members, [extra, belt])).toBeNull();
  });
  it("l'olio cambiato da solo non è un tagliando", () => {
    expect(tagliandoPrice('tagl', members, [t({ title: 'Olio motore', plans: [oil] })])).toBeNull();
  });
});

describe('prezzo di una scadenza', () => {
  const paid = (type: 'bollo' | 'revisione' | 'gomme_estive' | 'altro', doneDate: string, cents: number | null, title: string | null = null) => ({ type, doneDate, cents, title });

  it("è l'ultimo importo segnato; una volta pagata senza importo non lo cancella", () => {
    expect(deadlinePrice({ type: 'bollo', title: null }, [paid('bollo', '2024-01-31', 18_000), paid('bollo', '2025-01-31', 19_000), paid('bollo', '2026-01-31', null)], [])).toBe(19_000);
  });
  it('per la revisione vale il più recente tra importo e intervento', () => {
    const rev = service({ category: 'revisione', title: 'Revisione', cents: 7_900, date: '2026-03-01', plans: [] });
    expect(deadlinePrice({ type: 'revisione', title: null }, [paid('revisione', '2024-03-01', 6_700)], [rev])).toBe(7_900);
    expect(deadlinePrice({ type: 'revisione', title: null }, [], [{ ...rev, title: 'Revisione + Lampadina' }])).toBeNull();
  });
  it("per le gomme conta l'intervento di quel giorno, non l'acquisto di gomme nuove", () => {
    const swap = service({ category: 'gomme', title: 'Gomme', cents: 4_000, date: '2026-04-20', plans: [] });
    const newTyres = { ...swap, cents: 42_000, date: '2026-09-01' };
    expect(deadlinePrice({ type: 'gomme_estive', title: null }, [paid('gomme_estive', '2026-04-20', null)], [swap, newTyres])).toBe(4_000);
  });
  it('le scadenze «altro» si distinguono dal titolo', () => {
    expect(deadlinePrice({ type: 'altro', title: 'Garage' }, [paid('altro', '2026-01-01', 5_000, 'Telepass')], [])).toBeNull();
  });
});

describe('carburante', () => {
  it('un anno intero: la stessa spesa per i prossimi 12 mesi, in proporzione per meno giorni', () => {
    const entries = [{ date: '2025-06-01', cents: 99_999 }, { date: '2026-02-01', cents: 50_000 }, { date: '2026-10-01', cents: 23_000 }];
    expect(fuelForecast(entries, TODAY, 365)).toBe(73_000);
    expect(fuelForecast(entries, TODAY, 5)).toBe(1_000);
  });
  it('con meno di un anno la media è sui giorni che ci sono', () => {
    expect(fuelForecast([{ date: '2026-09-17', cents: 10_000 }], TODAY, 365)).toBe(36_500);
  });
  it('con meno di 3 mesi, senza rifornimenti o fermi da più di un anno non si sa', () => {
    expect(fuelForecast([{ date: '2026-10-01', cents: 10_000 }], TODAY, 365)).toBeNull();
    expect(fuelForecast([], TODAY, 365)).toBeNull();
    expect(fuelForecast([{ date: '2025-01-01', cents: 10_000 }], TODAY, 365)).toBeNull();
  });
});

describe('totale', () => {
  const vehicle = {
    id: 'v',
    fuel: [] as { date: string; cents: number }[],
    sources: [
      source({ id: 'futura' }),
      source({ id: 'ignota', cents: null, first: { state: 'futura', date: '2027-02-01', estimated: false } }),
      source({ id: 'scaduta', cents: 14_000, first: { state: 'scaduta', date: '2026-12-01', estimated: false } }),
      source({ id: 'senzaMedia', first: { state: 'futura', date: null, estimated: false } }),
    ],
  };

  it('le scadute in cima, poi per data; il prezzo non noto si elenca ma non si somma', () => {
    const f = buildForecast([vehicle], 'mesi12', TODAY);
    expect(f.items.map((i) => i.source.id)).toEqual(['scaduta', 'ignota', 'futura']);
    expect(f).toMatchObject({ totalCents: 24_000, monthlyCents: 2_000, unknownCount: 2, fuelCents: null, fuelUnknown: ['v'], withoutEstimate: 1 });
  });
  it('una spesa che si ripete conta una volta sola tra quelle non note (P102)', () => {
    const monthly = source({
      id: 'rata', cents: null, first: { state: 'futura', date: '2027-01-10', estimated: false },
      next: adminNext('assicurazione', 1),
    });
    const f = buildForecast([{ id: 'v', fuel: [], sources: [monthly] }], 'mesi12', TODAY);
    expect(f.items.length).toBeGreaterThan(5);
    expect(f.unknownCount).toBe(2); // la rata e il carburante
  });
  it('senza prezzi né scadenze non c\'è niente da contare (P102)', () => {
    expect(buildForecast([{ id: 'v', fuel: [], sources: [] }], 'mesi12', TODAY)).toMatchObject({ totalCents: 0, unknownCount: 0, fuelUnknown: ['v'] });
  });
  it('fino al 31 dicembre non c\'è la media al mese', () => {
    expect(buildForecast([vehicle], 'anno', TODAY)).toMatchObject({ totalCents: 14_000, monthlyCents: null });
  });
  it('più auto si sommano, carburante compreso', () => {
    const other = { id: 'w', sources: [source({ id: 'altra', vehicleId: 'w' })], fuel: [{ date: '2026-01-10', cents: 35_000 }] };
    const f = buildForecast([vehicle, other], 'mesi12', TODAY);
    expect(f.fuelCents).toBe(36_500);
    expect(f.totalCents).toBe(24_000 + 10_000 + 36_500);
    expect(f.fuelUnknown).toEqual(['v']);
  });
  it('un\'auto senza registro dei rifornimenti non ha un carburante mancante (P103)', () => {
    const electric = { id: 'e', fuel: [], sources: [source({ id: 'voce', vehicleId: 'e' })], noFuelLog: true };
    expect(buildForecast([electric], 'mesi12', TODAY)).toMatchObject({ fuelCents: null, fuelUnknown: [], fuelKnown: 0, unknownCount: 0 });
    expect(buildForecast([vehicle, electric], 'mesi12', TODAY)).toMatchObject({ fuelUnknown: ['v'], fuelKnown: 0 });
    // Vecchi rifornimenti che bastano per una stima: si tiene.
    const before = { ...electric, fuel: [{ date: '2026-01-10', cents: 35_000 }] };
    expect(buildForecast([before], 'mesi12', TODAY)).toMatchObject({ fuelCents: 36_500, fuelKnown: 1 });
  });
});

describe('testi', () => {
  it('quando cade una voce', () => {
    expect(forecastWhen({ state: 'scaduta', date: '2026-12-05', estimated: false }, true)).toBe('già scaduta · 05/12/2026');
    expect(forecastWhen({ state: 'scaduta', date: null, estimated: false }, false)).toBe('già scaduto');
    expect(forecastWhen({ state: 'probabile', date: '2026-12-20', estimated: false }, false)).toBe('forse già raggiunto · 20/12/2026');
    expect(forecastWhen({ state: 'futura', date: '2027-03-14', estimated: true }, false)).toBe('14/03/2027 (stimata)');
  });
  it('cosa manca nel totale, al singolare e al plurale', () => {
    expect(missingText(0, 0)).toBeNull();
    expect(missingText(1, 0)).toBe('Manca 1 voce con importo non noto');
    expect(missingText(3, 0)).toBe('Mancano 3 voci con importo non noto');
    expect(missingText(0, 1)).toBe('Manca 1 voce senza data');
    expect(missingText(3, 2)).toBe('Mancano 3 voci con importo non noto e 2 voci senza data');
    expect(missingText(1, 1)).toBe('Mancano 1 voce con importo non noto e 1 voce senza data');
  });
});
