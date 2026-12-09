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
  STANDARD_PLANS,
  toServiceSlot,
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
  it('candele, impianto GPL e impianto diesel solo dove servono', () => {
    expect(categoryFitsFuel('candele', 'diesel')).toBe(false);
    expect(categoryFitsFuel('impianto_gpl', 'benzina')).toBe(false);
    expect(categoryFitsFuel('impianto_diesel', 'diesel')).toBe(true);
    expect(categoryFitsFuel('impianto_diesel', 'benzina_gpl')).toBe(false);
    expect(categoryFitsFuel('olio_filtri', 'diesel')).toBe(true);
    expect(categoryFitsFuel('candele', null)).toBe(true);
  });
});
