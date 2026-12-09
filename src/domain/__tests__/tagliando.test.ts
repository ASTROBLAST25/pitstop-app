/**
 * Test: il tagliando come gruppo e "Sistema il tagliando" (v1.1, SPEC.md §5.7 e §6.2 S5).
 */
import type { ServiceSlot } from '../standard-plans';
import {
  groupTagliando,
  partLabel,
  proposeTagliandoFixes,
  setupPlanQuestions,
  setupTagliandoFollowers,
  tagliandoParts,
  type FixablePlan,
  type GroupableDue,
} from '../tagliando';

const NO_PARTS = { timingDrive: null, hasAdblue: false };

function due(
  id: string,
  slot: ServiceSlot,
  status: GroupableDue['status'],
  date: string | null,
  category = 'olio_filtri',
  position = 0,
): GroupableDue {
  return { id, plan: { serviceSlot: slot, category, position }, status, date, kmLeft: null };
}

describe('gruppo del tagliando', () => {
  it('senza un piano "È il tagliando" nessun gruppo', () => {
    const plans = [due('a', 'ogni', 'ok', '2027-03-01'), due('b', 'parte', 'ok', '2028-01-01')];
    expect(groupTagliando(plans)).toEqual({ group: null, others: plans });
  });

  it('dentro i piani "a ogni tagliando" e "quando tocca"; fuori quelli a parte', () => {
    const t = due('t', 'tagliando', 'ok', '2027-03-01', 'tagliando');
    const olio = due('o', 'ogni', 'ok', '2027-03-01');
    const aria = due('a', 'alterno', 'in_arrivo', '2027-01-10');
    const cinghia = due('c', 'parte', 'ok', '2030-01-01', 'distribuzione');
    const { group, others } = groupTagliando([aria, t, olio, cinghia]);
    expect(group?.tagliando).toBe(t);
    expect(group?.members.map((m) => m.id)).toEqual(['a', 'o']);
    expect(others.map((m) => m.id)).toEqual(['c']);
    // Il colore della voce è quello del piano messo peggio.
    expect(group?.lead).toBe(aria);
  });

  it('il piano guida salta quelli da completare; se sono tutti da completare è il tagliando', () => {
    const t = due('t', 'tagliando', 'ok', '2027-03-01', 'tagliando');
    const nuovo = due('n', 'alterno', 'da_completare', null, 'freni');
    expect(groupTagliando([nuovo, t]).group?.lead).toBe(t);
    const t2 = due('t', 'tagliando', 'da_completare', null, 'tagliando');
    expect(groupTagliando([t2, nuovo]).group?.lead).toBe(t2);
  });

  it('con due piani "È il tagliando" vale il primo per posizione; l\'altro resta fuori', () => {
    const t1 = due('t1', 'tagliando', 'ok', '2027-03-01', 'tagliando', 5);
    const t2 = due('t2', 'tagliando', 'scaduto', '2026-01-01', 'tagliando', 1);
    const { group, others } = groupTagliando([t2, t1]);
    expect(group?.tagliando).toBe(t2);
    expect(others).toEqual([t1]);
  });

  it('divisi per parte: olio e filtri, GPL, diesel, candele, freni, controlli, poi le altre per nome', () => {
    const labels: Record<string, string> = { freni: 'Freni', olio_filtri: 'Olio e filtri', tagliando: 'Tagliando', zeta: 'Accessori', altro: 'Altro' };
    const labelOf = (c: string) => labels[c] ?? c;
    const items = ['altro', 'freni', 'tagliando', 'olio_filtri', 'zeta', 'freni'].map((category, i) => ({ id: `${i}`, plan: { category } }));
    const parts = tagliandoParts(items, labelOf);
    expect(parts.map((p) => p.category)).toEqual(['olio_filtri', 'freni', 'tagliando', 'zeta', 'altro']);
    expect(parts[1].items.map((i) => i.id)).toEqual(['1', '5']);
    expect(partLabel('tagliando', labelOf)).toBe('Controlli');
    expect(partLabel('freni', labelOf)).toBe('Freni');
  });
});

function plan(id: string, key: string | null, slot: ServiceSlot, km: number | null, months: number | null, active = true): FixablePlan {
  return { id, name: key ?? id, templateItemKey: key, serviceSlot: slot, intervalKm: km, intervalMonths: months, active };
}

describe('Sistema il tagliando', () => {
  // Come la Grande Punto dell'app vera dopo la migrazione 8 (vecchio modello Fiat).
  const grandePunto = [
    plan('t', 'tagliando', 'tagliando', 15000, 12),
    plan('olio', 'olio', 'alterno', 30000, 24),
    plan('aria', 'filtro-aria', 'alterno', 30000, 24),
    plan('abitacolo', 'filtro-abitacolo', 'alterno', 30000, 24),
    plan('gpl', 'filtro-gpl', 'alterno', 30000, 24),
    plan('candele', 'candele', 'alterno', 30000, 24),
    plan('punterie', 'punterie', 'alterno', 30000, 24),
    plan('freni', 'liquido-freni', 'alterno', null, 24),
    plan('cinghia', 'distribuzione', 'parte', 120000, 72),
    plan('acqua', 'liquido-refrigerante', 'parte', 210000, 120),
  ];

  it('Grande Punto: olio e filtri a ogni tagliando con l\'intervallo del tagliando', () => {
    const fixes = proposeTagliandoFixes('benzina_gpl', NO_PARTS, grandePunto);
    expect(fixes.changes.map((c) => c.planId).sort()).toEqual(['abitacolo', 'aria', 'gpl', 'olio']);
    expect(fixes.changes.find((c) => c.planId === 'olio')).toMatchObject({
      from: { slot: 'alterno', intervalKm: 30000, intervalMonths: 24 },
      to: { slot: 'ogni', intervalKm: 15000, intervalMonths: 12 },
    });
  });

  it('Grande Punto: si aggiunge solo il controllo freni (di base); le facoltative no (P48)', () => {
    const fixes = proposeTagliandoFixes('benzina_gpl', NO_PARTS, grandePunto);
    expect(fixes.additions.map((a) => a.key)).toEqual(['controllo-freni']);
    expect(fixes.additions[0]).toMatchObject({ slot: 'ogni', intervalKm: 15000, intervalMonths: 12 });
  });

  it('un piano "a parte" che sta nel tagliando passa a "quando tocca" con il suo intervallo', () => {
    const rio = [
      plan('t', 'tagliando', 'tagliando', 15000, 12),
      plan('aria', 'filtro-aria', 'parte', 60000, 48),
      plan('candele', 'candele', 'parte', 150000, null),
    ];
    const fixes = proposeTagliandoFixes('benzina_gpl', NO_PARTS, rio);
    expect(fixes.changes.find((c) => c.planId === 'candele')).toMatchObject({
      to: { slot: 'alterno', intervalKm: 150000, intervalMonths: null },
    });
    expect(fixes.changes.find((c) => c.planId === 'aria')?.to).toEqual({ slot: 'ogni', intervalKm: 15000, intervalMonths: 12 });
  });

  it('non tocca i piani disattivati, quelli fatti a mano e i lavori a parte; un piano disattivato non si ripropone', () => {
    const list = [
      plan('t', 'tagliando', 'tagliando', 15000, 12),
      plan('olio', 'olio', 'alterno', 30000, 24, false),
      plan('mio', null, 'alterno', 30000, 24),
      plan('cinghia', 'distribuzione', 'parte', 120000, 72),
    ];
    const fixes = proposeTagliandoFixes('benzina', NO_PARTS, list);
    expect(fixes.changes).toEqual([]);
    expect(fixes.additions.map((a) => a.key)).not.toContain('olio');
  });

  it('senza un tagliando attivo, o con i piani già a posto, nessuna proposta', () => {
    expect(proposeTagliandoFixes('benzina_gpl', NO_PARTS, grandePunto.slice(1))).toEqual({ changes: [], additions: [] });
    const done = proposeTagliandoFixes('diesel', { timingDrive: 'catena', hasAdblue: true }, [
      plan('t', 'tagliando', 'tagliando', 15000, 12),
      plan('olio', 'olio', 'ogni', 15000, 12),
      plan('aria', 'filtro-aria', 'ogni', 15000, 12),
      plan('abitacolo', 'filtro-abitacolo', 'ogni', 15000, 12),
      plan('cf', 'controllo-freni', 'ogni', 15000, 12),
      plan('past', 'pastiglie', 'alterno', 30000, null),
      plan('disc', 'dischi', 'alterno', 60000, null),
      plan('lf', 'liquido-freni', 'alterno', null, 24),
      plan('gas', 'filtro-gasolio', 'alterno', 30000, 24),
      plan('fap', 'fap', 'ogni', 15000, 12),
      plan('ad', 'adblue', 'ogni', 15000, 12),
    ]);
    expect(done).toEqual({ changes: [], additions: [] });
  });
});

describe('procedura guidata: piani "A ogni tagliando" che seguono il tagliando', () => {
  const sp = (id: string, slot: ServiceSlot, position: number, intervalKm: number | null = 15000) => ({
    id,
    serviceSlot: slot,
    position,
    intervalKm,
  });
  const T = sp('t', 'tagliando', 0);
  const OLIO = sp('olio', 'ogni', 1);
  const FRENI = sp('freni', 'ogni', 2);
  const PASTIGLIE = sp('pastiglie', 'alterno', 3, 30000);
  const CINGHIA = sp('cinghia', 'parte', 4, 120000);
  const ALL = [T, OLIO, FRENI, PASTIGLIE, CINGHIA];

  it('tagliando da chiedere: i piani "A ogni tagliando" da completare lo seguono, gli altri no', () => {
    expect(setupTagliandoFollowers(ALL, ALL)).toEqual({ tagliando: T, followers: [OLIO, FRENI] });
  });

  it('solo i piani ancora da completare seguono il tagliando', () => {
    expect(setupTagliandoFollowers(ALL, [T, FRENI, CINGHIA]).followers).toEqual([FRENI]);
  });

  it('tagliando già completato o assente: nessun piano lo segue (si chiedono tutti)', () => {
    expect(setupTagliandoFollowers(ALL, [OLIO, FRENI])).toEqual({ tagliando: null, followers: [] });
    expect(setupTagliandoFollowers([OLIO, FRENI], [OLIO, FRENI])).toEqual({ tagliando: null, followers: [] });
  });

  it('con due tagliandi conta il primo per posizione, come nelle Scadenze', () => {
    const T2 = sp('t2', 'tagliando', 9);
    expect(setupTagliandoFollowers([T2, ...ALL], [T2, OLIO])).toEqual({ tagliando: null, followers: [] });
    expect(setupTagliandoFollowers([T2, ...ALL], [T2, T, OLIO])).toEqual({ tagliando: T, followers: [OLIO] });
  });

  it('un piano a km non segue un tagliando solo a mesi; uno a mesi sì', () => {
    const T_MESI = sp('t', 'tagliando', 0, null);
    const LIQUIDO = sp('liquido', 'ogni', 5, null);
    const plans = [T_MESI, OLIO, LIQUIDO];
    expect(setupTagliandoFollowers(plans, plans).followers).toEqual([LIQUIDO]);
  });
});

describe('procedura guidata: quali piani si chiedono', () => {
  const sp = (id: string, slot: ServiceSlot, position: number) => ({ id, serviceSlot: slot, position, intervalKm: 15000 });
  const T = sp('t', 'tagliando', 0);
  const OLIO = sp('olio', 'ogni', 1);
  const PASTIGLIE = sp('pastiglie', 'alterno', 2);
  const CINGHIA = sp('cinghia', 'parte', 3);
  const ALL = [T, OLIO, PASTIGLIE, CINGHIA];

  it('prima configurazione: solo il tagliando; i piani "A ogni tagliando" lo seguono', () => {
    expect(setupPlanQuestions(ALL, ALL, true)).toEqual({ asked: [T], tagliando: T, followers: [OLIO] });
  });

  it('prima configurazione: anche la cinghia, dopo il tagliando (P48)', () => {
    const BELT = { ...CINGHIA, templateItemKey: 'distribuzione' };
    const plans = [T, OLIO, PASTIGLIE, BELT];
    expect(setupPlanQuestions(plans, plans, true).asked).toEqual([T, BELT]);
    // Tagliando già completato: solo la cinghia.
    expect(setupPlanQuestions(plans, [OLIO, PASTIGLIE, BELT], true).asked).toEqual([BELT]);
  });

  it('prima configurazione senza tagliando da chiedere: nessun piano', () => {
    expect(setupPlanQuestions(ALL, [OLIO, PASTIGLIE, CINGHIA], true).asked).toEqual([]);
    expect(setupPlanQuestions([OLIO, CINGHIA], [OLIO, CINGHIA], true).asked).toEqual([]);
  });

  it('«Completa ora»: tutti i piani da completare, tranne quelli che seguono il tagliando', () => {
    expect(setupPlanQuestions(ALL, ALL, false).asked).toEqual([T, PASTIGLIE, CINGHIA]);
    // Tagliando già completato: si chiedono anche i piani "A ogni tagliando".
    expect(setupPlanQuestions(ALL, [OLIO, PASTIGLIE, CINGHIA], false).asked).toEqual([OLIO, PASTIGLIE, CINGHIA]);
  });
});
