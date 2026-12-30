/**
 * Test: piani proposti in base all'alimentazione e "Al tagliando" (v1.1, SPEC.md §5.5, §6.2 S3).
 */
import { categoryFitsFuel } from '../service';
import {
  alternateDueNow,
  findTagliandoPlan,
  inferServiceSlot,
  missingStandardPlans,
  proposeDeadlines,
  proposePlans,
  serviceSlotChoices,
  splitCopyablePlans,
  noteForFuel,
  STANDARD_PLANS,
  toServiceSlot,
  obsoletePlans,
} from '../standard-plans';

const keys = (list: { key: string }[]) => list.map((p) => p.key);
const NO_PARTS = { timingDrive: null, hasAdblue: false } as const;

describe('serviceSlotChoices', () => {
  it("«È il tagliando» non si propone, tranne a chi lo è già", () => {
    expect(serviceSlotChoices('parte')).toEqual(['ogni', 'alterno', 'parte']);
    expect(serviceSlotChoices('ogni')).toEqual(['ogni', 'alterno', 'parte']);
    expect(serviceSlotChoices('tagliando')).toEqual(['tagliando', 'ogni', 'alterno', 'parte']);
  });
});

describe('proposePlans', () => {
  it('benzina: candele sì, niente GPL né diesel', () => {
    const k = keys(proposePlans('benzina', NO_PARTS));
    expect(k).toEqual(expect.arrayContaining(['tagliando', 'olio', 'candele', 'distribuzione']));
    for (const no of ['filtro-gpl', 'valvole', 'fap', 'candelette', 'filtro-gasolio', 'adblue']) expect(k).not.toContain(no);
  });

  it('benzina e GPL: anche la parte del GPL', () => {
    const k = keys(proposePlans('benzina_gpl', NO_PARTS));
    expect(k).toEqual(expect.arrayContaining(['candele', 'filtro-gpl', 'gpl-fase-liquida', 'valvole']));
    expect(k).not.toContain('fap');
  });

  it('diesel: FAP, candelette e filtro gasolio; AdBlue solo se c’è', () => {
    const k = keys(proposePlans('diesel', NO_PARTS));
    expect(k).toEqual(expect.arrayContaining(['fap', 'candelette', 'filtro-gasolio']));
    expect(k).not.toContain('candele');
    expect(k).not.toContain('adblue');
    expect(keys(proposePlans('diesel', { timingDrive: null, hasAdblue: true }))).toContain('adblue');
  });

  it('la cinghia si propone con "cinghia" e con "non lo so", non con la catena', () => {
    expect(keys(proposePlans('benzina', { timingDrive: 'cinghia', hasAdblue: false }))).toContain('distribuzione');
    expect(keys(proposePlans('benzina', NO_PARTS))).toContain('distribuzione');
    expect(keys(proposePlans('benzina', { timingDrive: 'catena', hasAdblue: false }))).not.toContain('distribuzione');
  });

  it('senza alimentazione niente', () => {
    expect(proposePlans(null, NO_PARTS)).toEqual([]);
  });

  it('ogni piano proposto ha un solo "È il tagliando" e chiavi diverse', () => {
    expect(STANDARD_PLANS.filter((p) => p.slot === 'tagliando')).toHaveLength(1);
    expect(new Set(keys([...STANDARD_PLANS])).size).toBe(STANDARD_PLANS.length);
  });
});

describe('proposeDeadlines', () => {
  it('il serbatoio GPL solo con il GPL', () => {
    expect(proposeDeadlines('benzina_gpl').map((d) => d.type)).toContain('serbatoio_gpl');
    expect(proposeDeadlines('diesel').map((d) => d.type)).toEqual(['assicurazione', 'bollo', 'revisione']);
  });
});

describe('missingStandardPlans', () => {
  it('dopo il passaggio a GPL propone solo la parte del GPL che manca', () => {
    const existing = keys(proposePlans('benzina', NO_PARTS));
    expect(keys(missingStandardPlans('benzina_gpl', NO_PARTS, existing))).toEqual(['filtro-gpl', 'gpl-fase-liquida', 'valvole']);
  });

  it('il controllo punterie dei vecchi modelli vale come controllo valvole; i piani fatti a mano non contano', () => {
    const existing = [...keys(proposePlans('benzina', NO_PARTS)), 'punterie', null];
    expect(keys(missingStandardPlans('benzina_gpl', NO_PARTS, existing))).toEqual(['filtro-gpl', 'gpl-fase-liquida']);
  });
});

describe('inferServiceSlot', () => {
  const tagliando = { intervalKm: 15_000, intervalMonths: 12 };

  it('stesso intervallo → a ogni tagliando; il doppio → uno sì e uno no; altro → a parte', () => {
    expect(inferServiceSlot({ intervalKm: 15_000, intervalMonths: 12 }, tagliando)).toBe('ogni');
    expect(inferServiceSlot({ intervalKm: 30_000, intervalMonths: 24 }, tagliando)).toBe('alterno');
    expect(inferServiceSlot({ intervalKm: null, intervalMonths: 24 }, tagliando)).toBe('alterno');
    expect(inferServiceSlot({ intervalKm: 120_000, intervalMonths: 72 }, tagliando)).toBe('parte');
  });

  it('misure in disaccordo, nessuna misura in comune o nessun tagliando → a parte', () => {
    expect(inferServiceSlot({ intervalKm: 15_000, intervalMonths: 24 }, tagliando)).toBe('parte');
    expect(inferServiceSlot({ intervalKm: 15_000, intervalMonths: null }, { intervalKm: null, intervalMonths: 12 })).toBe('parte');
    expect(inferServiceSlot({ intervalKm: 15_000, intervalMonths: 12 }, null)).toBe('parte');
  });

  it('un valore sconosciuto nel database vale "a parte"', () => {
    expect(toServiceSlot('boh')).toBe('parte');
    expect(toServiceSlot(null)).toBe('parte');
    expect(toServiceSlot('alterno')).toBe('alterno');
  });
});

describe('findTagliandoPlan', () => {
  const plan = (id: string, over: object) => ({
    id,
    serviceSlot: null,
    templateItemKey: null,
    category: 'altro',
    position: 0,
    ...over,
  });

  it('prima quello segnato, poi la voce "tagliando", poi la categoria', () => {
    const a = plan('a', { category: 'tagliando', position: 0 });
    const b = plan('b', { templateItemKey: 'tagliando', position: 1 });
    const c = plan('c', { serviceSlot: 'tagliando', position: 2 });
    expect(findTagliandoPlan([a, b, c])?.id).toBe('c');
    expect(findTagliandoPlan([a, b])?.id).toBe('b');
    expect(findTagliandoPlan([a])?.id).toBe('a');
    expect(findTagliandoPlan([plan('x', {})])).toBeNull();
  });
});

describe('alternateDueNow', () => {
  const tagliando = { intervalKm: 15_000, intervalMonths: 12 };
  const service = { date: '2026-12-08', km: 100_000 } as const;
  const every2 = { intervalKm: 30_000, intervalMonths: 24 };

  it('fatto due tagliandi fa: tocca adesso', () => {
    expect(alternateDueNow({ ...every2, base: { date: '2024-12-01', km: 70_000 } }, tagliando, service)).toBe(true);
  });

  it('fatto al tagliando scorso: tocca al prossimo, non adesso', () => {
    expect(alternateDueNow({ ...every2, base: { date: '2025-12-01', km: 85_000 } }, tagliando, service)).toBe(false);
  });

  it('tocca anche solo per la data', () => {
    expect(alternateDueNow({ intervalKm: null, intervalMonths: 24, base: { date: '2025-01-10', km: null } }, tagliando, service)).toBe(true);
    expect(alternateDueNow({ intervalKm: null, intervalMonths: 24, base: { date: '2026-01-10', km: null } }, tagliando, service)).toBe(false);
  });

  it('senza ultima volta non si sa: non tocca', () => {
    expect(alternateDueNow({ ...every2, base: null }, tagliando, service)).toBe(false);
  });
});

describe('categorie e alimentazione', () => {
  it('impianto GPL e impianto diesel solo dove servono', () => {
    expect(categoryFitsFuel('impianto_gpl', 'benzina')).toBe(false);
    expect(categoryFitsFuel('impianto_diesel', 'diesel')).toBe(true);
    expect(categoryFitsFuel('impianto_diesel', 'benzina_gpl')).toBe(false);
    expect(categoryFitsFuel('olio_filtri', 'diesel')).toBe(true);
    expect(categoryFitsFuel('impianto_gpl', null)).toBe(true);
  });
});

describe("«Copia da un'altra auto» (21/12/2026)", () => {
  const p = (id: string, name: string, category: string, templateItemKey: string | null, serviceSlot: 'tagliando' | 'ogni' | 'parte' = 'parte') => ({
    id,
    name,
    category,
    templateItemKey,
    serviceSlot,
  });
  const source = [
    p('t', 'Tagliando', 'tagliando', 'tagliando', 'tagliando'),
    p('aria', 'Filtro aria', 'olio_filtri', 'filtro_aria', 'ogni'),
    p('gpl', 'Filtro GPL', 'impianto_gpl', 'filtro_gpl'),
    p('spaz', 'Spazzole', 'carrozzeria', null),
    p('punt', 'Punterie', 'olio_filtri', 'punterie'),
    p('cinghia', 'Cinghia distribuzione', 'olio_filtri', 'distribuzione'),
  ];

  test("non propone quelle che l'auto ha già né il filtro GPL a un'auto a benzina", () => {
    const target = [
      p('t2', 'Tagliando Fiat', 'tagliando', null, 'tagliando'),
      p('aria2', 'Filtro aria', 'olio_filtri', 'filtro_aria', 'ogni'),
      p('spaz2', ' spazzole ', 'carrozzeria', null),
      p('valv', 'Gioco valvole', 'olio_filtri', 'valvole'),
    ];
    const split = splitCopyablePlans(source, target, 'benzina');
    expect(split.copyable.map((x) => x.id)).toEqual(['cinghia']);
    expect(split.alreadyThere).toBe(4);
    expect(split.notForCar).toBe(1);
  });

  test('candele e candelette stanno in «Motore», ma si propongono solo alle auto a cui servono', () => {
    const plugs = [
      p('candele', 'Candele di accensione', 'olio_filtri', 'candele'),
      p('candelette', 'Candelette', 'olio_filtri', 'candelette'),
      p('mie', 'Cavi candele', 'olio_filtri', null),
    ];
    const ids = (fuel: string | null) => splitCopyablePlans(plugs, [], fuel).copyable.map((x) => x.id);
    expect(ids('benzina')).toEqual(['candele', 'mie']);
    expect(ids('benzina_gpl')).toEqual(['candele', 'mie']);
    expect(ids('diesel')).toEqual(['candelette', 'mie']);
    expect(ids('altro')).toEqual(['candele', 'mie']);
    expect(splitCopyablePlans(plugs, [], 'diesel').notForCar).toBe(1);
  });

  test('a un\'auto a GPL senza scadenze si propone tutto', () => {
    const split = splitCopyablePlans(source, [], 'benzina_gpl');
    expect(split).toEqual({ copyable: source, alreadyThere: 0, notForCar: 0 });
  });

  test('cinghia e AdBlue seguono le parti dell\'auto', () => {
    const list = [
      p('cinghia', 'Cinghia', 'olio_filtri', 'distribuzione'),
      p('adblue', 'AdBlue', 'impianto_diesel', 'adblue'),
      p('mia', 'Catena da controllare', 'olio_filtri', null),
    ];
    const ids = (fuel: string, timingDrive: 'cinghia' | 'catena' | null, hasAdblue: boolean) =>
      splitCopyablePlans(list, [], fuel, { timingDrive, hasAdblue }).copyable.map((x) => x.id);
    expect(ids('diesel', 'cinghia', true)).toEqual(['cinghia', 'adblue', 'mia']);
    expect(ids('diesel', null, false)).toEqual(['cinghia', 'mia']);
    expect(ids('diesel', 'catena', false)).toEqual(['mia']);
    expect(ids('benzina', 'catena', false)).toEqual(['mia']);
  });

  test('una cinghia di distribuzione scritta a mano non si copia a un\'auto con la catena', () => {
    const list = [
      p('mano', 'cinghia distribuzione e pompa', 'olio_filtri', null),
      p('servizi', 'Cinghia servizi', 'olio_filtri', null),
      p('catena', 'Controllo catena distribuzione (non cinghia)', 'olio_filtri', null),
    ];
    const split = (timingDrive: 'cinghia' | 'catena' | null) => splitCopyablePlans(list, [], 'benzina', { timingDrive, hasAdblue: false });
    expect(split('catena').copyable.map((x) => x.id)).toEqual(['servizi', 'catena']);
    expect(split('catena').notForCar).toBe(1);
    expect(split('cinghia').copyable).toHaveLength(3);
    expect(split(null).copyable).toHaveLength(3);
  });

  test('ad «altro» non si copiano i lavori di GPL e diesel, anche scritti a mano', () => {
    const list = [
      p('gpl', 'Il mio GPL', 'impianto_gpl', null),
      p('fap', 'FAP', 'impianto_diesel', 'fap'),
      p('olio', 'Olio', 'olio_filtri', 'olio'),
    ];
    const split = splitCopyablePlans(list, [], 'altro', { timingDrive: null, hasAdblue: false });
    expect(split.copyable.map((x) => x.id)).toEqual(['olio']);
    expect(split.notForCar).toBe(2);
  });

  test('le frasi sul GPL si vedono solo sulle auto a GPL; le note scritte a mano restano', () => {
    const plugs = STANDARD_PLANS.find((x) => x.key === 'candele')!.note;
    const valves = STANDARD_PLANS.find((x) => x.key === 'valvole')!.note;
    expect(noteForFuel(plugs, 'benzina_gpl')).toBe(plugs);
    expect(noteForFuel(plugs, 'benzina')).toBeNull();
    expect(noteForFuel(valves, 'benzina')).toBe("Se il motore ha le punterie idrauliche non serve: chiedi all'officina.");
    expect(noteForFuel(`${plugs} NGK`, 'benzina')).toBe(`${plugs} NGK`);
    expect(noteForFuel(null, 'benzina')).toBeNull();
  });
});

describe('obsoletePlans (dopo «Modifica auto»)', () => {
  const car = (fuel: 'benzina' | 'diesel' | 'benzina_gpl' | 'altro', timingDrive: 'cinghia' | 'catena' | null = 'catena', hasAdblue = false) => ({
    fuel,
    parts: { timingDrive, hasAdblue },
  });
  const plans = ['tagliando', 'olio', 'candele', 'valvole', 'punterie', 'distribuzione', 'filtro-gpl', 'adblue', 'filtro-gasolio'].map(
    (templateItemKey) => ({ templateItemKey }),
  );
  const keys = (a: ReturnType<typeof car>, b: ReturnType<typeof car>, list: { templateItemKey: string | null }[] = plans) =>
    obsoletePlans(a, b, list).map((p) => p.templateItemKey);

  it('catena al posto di «Non lo so», GPL tolto, AdBlue tolto', () => {
    expect(keys(car('benzina', null), car('benzina'))).toEqual(['distribuzione']);
    expect(keys(car('benzina_gpl'), car('benzina'))).toEqual(['filtro-gpl']);
    expect(keys(car('diesel', 'catena', true), car('diesel'))).toEqual(['adblue']);
  });

  it('da benzina a diesel le candele non servono; con «altro» le candele restano', () => {
    expect(keys(car('benzina'), car('diesel'))).toEqual(['candele']);
    expect(keys(car('benzina'), car('altro'))).toEqual([]);
    expect(keys(car('diesel'), car('altro'))).toEqual(['filtro-gasolio']);
    expect(keys(car('benzina_gpl'), car('altro'))).toEqual(['filtro-gpl']);
  });

  it('niente se non cambia niente che conta, e mai i lavori creati a mano', () => {
    expect(keys(car('benzina'), car('benzina_gpl'))).toEqual([]);
    expect(keys(car('benzina', 'cinghia'), car('benzina'), [{ templateItemKey: null }])).toEqual([]);
  });
});
