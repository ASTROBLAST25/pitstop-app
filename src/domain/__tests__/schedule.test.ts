/**
 * Regole di calcolo delle scadenze: esempi della specifica (SPEC.md §7.2–§7.4, §13.1 CA-01…CA-09).
 */
import type { Reading } from '../odometer';
import {
  averageKmPerDay,
  chooseBase,
  compareDue,
  adminWarningDays,
  computeAdminSchedule,
  computePlanSchedule,
  describeRecurrence,
  describeRate,
  describeRateShort,
  insuranceRecurrenceOptions,
  describePlan,
  estimateDateForKm,
  explainPlan,
  gplTankDue,
  kmContextFrom,
  nextRevisionAfter,
  plusMonths,
  proposeNextDue,
  newCarDue,
  proposeRevision,
  type KmContext,
  type PlanBase,
  type PlanRule,
} from '../schedule';

let nextId = 0;
function r(date: string, km: number): Reading {
  nextId += 1;
  return { id: `r${nextId}`, date, km };
}

const kmContext = (readings: Reading[]): KmContext => kmContextFrom(readings);

const manual = (date: string, km: number | null): PlanBase => ({ date, km, source: 'manuale' });

describe('CA-01 / CA-02: media km al giorno (§7.2)', () => {
  it('esempio 1: 7.000 km in 365 giorni = 19,18 km/giorno', () => {
    const rate = averageKmPerDay([r('2025-12-01', 186_000), r('2026-12-01', 193_000)]);
    expect(rate).not.toBeNull();
    expect(rate!.kmPerDay).toBeCloseTo(19.18, 2);
  });

  it('esempio 2: letture distanti 11 giorni, nessuna lettura di 30 giorni prima → non disponibile', () => {
    expect(averageKmPerDay([r('2026-11-20', 192_500), r('2026-12-01', 193_000)])).toBeNull();
  });

  it('testo: breve per la Home, con il periodo nelle altre pagine', () => {
    const rate = averageKmPerDay([r('2025-12-01', 186_000), r('2026-12-01', 193_000)])!;
    expect(describeRateShort(rate)).toBe('Media: 19 km al giorno');
    expect(describeRate(rate)).toBe('Media: 19 km al giorno (dal 01/12/2025 al 01/12/2026).');
  });

  it('una sola lettura → non disponibile', () => {
    expect(averageKmPerDay([r('2026-12-01', 193_000)])).toBeNull();
  });

  it('usa la lettura più vecchia degli ultimi 365 giorni, ignorando quelle precedenti', () => {
    const rate = averageKmPerDay([r('2020-01-01', 100_000), r('2025-12-01', 186_000), r('2026-12-01', 193_000)]);
    expect(rate!.from.km).toBe(186_000);
  });

  it('se nell’ultimo anno ci sono meno di 30 giorni, prende la più recente di almeno 30 giorni prima', () => {
    const rate = averageKmPerDay([r('2024-06-01', 150_000), r('2026-11-20', 192_500), r('2026-12-01', 193_000)]);
    expect(rate!.from.date).toBe('2024-06-01');
    expect(rate!.kmPerDay).toBeCloseTo(43_000 / 913, 5);
  });

  it('auto ferma: media 0 → nessuna data stimata', () => {
    const rate = averageKmPerDay([r('2026-10-01', 193_000), r('2026-12-01', 193_000)]);
    expect(rate!.kmPerDay).toBe(0);
    expect(estimateDateForKm(195_000, r('2026-12-01', 193_000), 0)).toBeNull();
  });

  it('km già raggiunti da una lettura reale → nessuna stima', () => {
    expect(estimateDateForKm(190_000, r('2026-12-01', 193_000), 20)).toBeNull();
  });
});

describe('CA-03: piano esempio A (arriva prima la scadenza a tempo)', () => {
  const rule: PlanRule = { intervalKm: 30_000, intervalMonths: 24 };
  const base = manual('2025-03-15', 182_000);
  const km = kmContext([r('2025-12-01', 186_000), r('2026-12-01', 193_000)]);

  it('calcola D_t, K_due, D_k e D_eff', () => {
    const s = computePlanSchedule(rule, base, km, '2026-12-01');
    expect(s.dueDate).toBe('2027-03-15');
    expect(s.dueKm).toBe(212_000);
    expect(s.estDueDate).toBe('2029-08-18');
    expect(s.effectiveDate).toBe('2027-03-15');
    expect(s.kmLeft).toBe(19_000);
  });

  it.each([
    ['2026-12-01', 'ok', false],
    ['2027-02-12', 'ok', false],
    ['2027-02-13', 'in_arrivo', false],
    ['2027-03-15', 'in_arrivo', true],
    ['2027-03-16', 'scaduto', false],
  ])('al %s lo stato è %s', (today, status, dueToday) => {
    const s = computePlanSchedule(rule, base, km, today);
    expect(s.status).toBe(status);
    expect(s.dueToday).toBe(dueToday);
  });

  it('testi: "scade oggi" e "scaduto da 1 giorno"', () => {
    expect(describePlan(computePlanSchedule(rule, base, km, '2027-03-15'), '2027-03-15')).toBe('scade oggi');
    expect(describePlan(computePlanSchedule(rule, base, km, '2027-03-16'), '2027-03-16')).toBe('scaduto da 1 giorno');
  });

  it('spiegazione del calcolo come nella scheda del piano', () => {
    expect(explainPlan(computePlanSchedule(rule, base, km, '2026-12-01'))).toBe(
      'Scade il 15/03/2027 o a 212.000 km.',
    );
  });

  it('spiegazione senza stima dei km: dice cosa fare', () => {
    const fewReadings = kmContext([r('2026-12-01', 193_000)]);
    expect(explainPlan(computePlanSchedule(rule, base, fewReadings, '2026-12-01'))).toBe(
      'Scade il 15/03/2027 o a 212.000 km. Aggiorna i km di tanto in tanto: così ti dirò anche quando ci arrivi.',
    );
  });
});

describe('CA-04: piano esempio B (arrivano prima i km)', () => {
  const rule: PlanRule = { intervalKm: 15_000, intervalMonths: 12 };
  const base = manual('2026-06-10', 186_600);
  const readings = [r('2025-12-01', 175_100), r('2026-12-01', 197_000)];
  const km = kmContext(readings);

  it('la spiegazione dice la stima dei km, perché arriva prima della data', () => {
    expect(explainPlan(computePlanSchedule(rule, base, km, '2026-12-01'))).toBe(
      'Scade il 10/06/2027 o a 201.600 km; stima per i km: 16/02/2027.',
    );
  });

  it('media 60 km/giorno; D_k, D_kpre e D_eff', () => {
    expect(km.kmPerDay).toBeCloseTo(60, 10);
    const s = computePlanSchedule(rule, base, km, '2026-12-01');
    expect(s.dueDate).toBe('2027-06-10');
    expect(s.dueKm).toBe(201_600);
    expect(s.warnKm).toBe(199_600);
    expect(s.estDueDate).toBe('2027-02-16');
    expect(s.estWarnDate).toBe('2027-01-14');
    expect(s.effectiveDate).toBe('2027-02-16');
  });

  it.each([
    ['2026-12-01', 'ok'],
    ['2027-01-13', 'ok'],
    ['2027-01-14', 'in_arrivo'],
    ['2027-02-15', 'in_arrivo'],
    ['2027-02-16', 'probabile'],
  ])('senza nuove letture, al %s lo stato è %s', (today, status) => {
    expect(computePlanSchedule(rule, base, km, today).status).toBe(status);
  });

  it('dopo una lettura di 201.700 km il 20/02/2027: scaduto', () => {
    const after = kmContext([...readings, r('2027-02-20', 201_700)]);
    const s = computePlanSchedule(rule, base, after, '2027-02-20');
    expect(s.status).toBe('scaduto');
    expect(describePlan(s, '2027-02-20')).toBe('km superati di 100');
  });

  it('testo per "probabilmente raggiunto"', () => {
    const s = computePlanSchedule(rule, base, km, '2027-02-16');
    expect(describePlan(s, '2027-02-16')).toBe('Forse hai già raggiunto i km: aggiornali');
  });
});

describe('CA-05: il piano riparte (esempio B2)', () => {
  it('la base diventa l’intervento collegato più recente', () => {
    const rule: PlanRule = { intervalKm: 30_000, intervalMonths: 24 };
    const service: PlanBase = { date: '2027-02-20', km: 201_900, source: 'intervento' };
    const base = chooseBase(manual('2025-03-15', 182_000), service);
    expect(base).toBe(service);
    const km = kmContext([r('2025-12-01', 186_000), r('2026-12-01', 193_000), r('2027-02-20', 201_900)]);
    const s = computePlanSchedule(rule, base, km, '2027-02-20');
    expect(s.dueKm).toBe(231_900);
    expect(s.dueDate).toBe('2029-02-20');
    expect(s.status).toBe('ok');
  });

  it('a parità di data vince la base con più km', () => {
    const a = manual('2026-05-01', 190_000);
    const b: PlanBase = { date: '2026-05-01', km: 190_500, source: 'intervento' };
    expect(chooseBase(a, b)).toBe(b);
    expect(chooseBase(a, null)).toBe(a);
    expect(chooseBase(null, null)).toBeNull();
  });
});

describe('CA-06: aritmetica dei mesi', () => {
  it.each([
    ['2027-01-31', 1, '2027-02-28'],
    ['2028-01-31', 1, '2028-02-29'],
    ['2024-02-29', 12, '2025-02-28'],
  ])('%s + %i mesi = %s', (from, months, expected) => {
    expect(plusMonths(from, months)).toBe(expected);
  });
});

describe('piani: casi particolari', () => {
  const km = kmContext([r('2025-12-01', 186_000), r('2026-12-01', 193_000)]);

  it('senza base: da completare', () => {
    const s = computePlanSchedule({ intervalKm: 15_000, intervalMonths: 12 }, null, km, '2026-12-01');
    expect(s.status).toBe('da_completare');
    expect(s.dueDate).toBeNull();
  });

  it('piano a km con base senza km: da completare', () => {
    const s = computePlanSchedule({ intervalKm: 15_000, intervalMonths: 12 }, manual('2026-01-01', null), km, '2026-12-01');
    expect(s.status).toBe('da_completare');
  });

  it('piano solo a tempo (liquido freni): la base senza km basta', () => {
    const s = computePlanSchedule({ intervalKm: null, intervalMonths: 24 }, manual('2025-01-10', null), km, '2026-12-01');
    expect(s.status).toBe('ok');
    expect(s.dueDate).toBe('2027-01-10');
    expect(s.dueKm).toBeNull();
    expect(s.effectiveDate).toBe('2027-01-10');
    expect(describePlan(s, '2026-12-01')).toBe('tra 40 giorni');
  });

  it('piano solo a km senza media: nessuna data, stato dai km reali', () => {
    const noRate: KmContext = { kmNow: 193_000, last: r('2026-12-01', 193_000), kmPerDay: null };
    const s = computePlanSchedule({ intervalKm: 10_000, intervalMonths: null }, manual('2026-01-01', 184_000), noRate, '2026-12-01');
    expect(s.effectiveDate).toBeNull();
    expect(s.status).toBe('in_arrivo');
    expect(describePlan(s, '2026-12-01')).toBe('mancano 1.000 km');
  });

  it('avanzamento: la parte più avanti tra tempo e km, tra 0 e 1', () => {
    const s = computePlanSchedule({ intervalKm: 30_000, intervalMonths: 24 }, manual('2025-03-15', 182_000), km, '2026-12-01');
    // tempo: 626 giorni su 730; km: 11.000 su 30.000
    expect(s.progress).toBeCloseTo(626 / 730, 5);
    const late = computePlanSchedule({ intervalKm: 30_000, intervalMonths: 24 }, manual('2020-01-01', 150_000), km, '2026-12-01');
    expect(late.progress).toBe(1);
  });
});

describe('CA-07: revisione (esempio C)', () => {
  it('prima revisione entro la fine del mese, 4 anni dopo l’immatricolazione', () => {
    expect(proposeRevision('2011-03-15', '2011-04-01')).toBe('2015-03-31');
  });

  it('dopo una revisione fatta: fine del mese, 24 mesi dopo', () => {
    expect(nextRevisionAfter('2025-03-12')).toBe('2027-03-31');
    expect(nextRevisionAfter('2027-02-20')).toBe('2029-02-28');
    expect(proposeNextDue('revisione', '2027-03-31', '2027-02-20', 24)).toBe('2029-02-28');
  });

  it('senza storico, al 07/12/2026: proposta 31/03/2027', () => {
    expect(proposeRevision('2011-03-15', '2026-12-07')).toBe('2027-03-31');
  });

  it('una proposta che cade oggi è ancora valida', () => {
    expect(proposeRevision('2011-03-15', '2027-03-31')).toBe('2027-03-31');
    expect(proposeRevision('2011-03-15', '2027-04-01')).toBe('2029-03-31');
  });
});

describe('CA-08: assicurazione (esempio D)', () => {
  it('la successiva parte dalla scadenza precedente, non dalla data di pagamento', () => {
    expect(proposeNextDue('assicurazione', '2027-07-05', '2027-07-01', 12)).toBe('2028-07-05');
    expect(proposeNextDue('assicurazione', '2027-07-05', '2027-07-01', 6)).toBe('2028-01-05');
    expect(proposeNextDue('bollo', '2027-01-31', '2027-01-20', 12)).toBe('2028-01-31');
  });

  it('"altro" senza ricorrenza: nessuna proposta', () => {
    expect(proposeNextDue('altro', '2027-07-05', '2027-07-01', null)).toBeNull();
  });
});

describe('CA-09: serbatoio GPL (esempio E)', () => {
  it('collaudo 20/09/2019 → scadenza 20/09/2029', () => {
    expect(gplTankDue('2019-09-20')).toBe('2029-09-20');
    expect(proposeNextDue('serbatoio_gpl', '2029-09-20', '2029-09-01', 120)).toBe('2039-09-01');
  });

  it('data sconosciuta → da completare', () => {
    expect(computeAdminSchedule(null, '2026-12-07').status).toBe('da_completare');
  });
});

describe('stato delle scadenze amministrative', () => {
  it.each([
    ['2027-06-04', 'ok', false],
    ['2027-06-05', 'in_arrivo', false],
    ['2027-07-05', 'in_arrivo', true],
    ['2027-07-06', 'scaduto', false],
  ])('scadenza 05/07/2027, al %s: %s', (today, status, dueToday) => {
    const s = computeAdminSchedule('2027-07-05', today);
    expect(s.status).toBe(status);
    expect(s.dueToday).toBe(dueToday);
  });

  it.each([
    [null, 30],
    [24, 30],
    [12, 30],
    [3, 30],
    [2, 7],
    [1, 7],
  ])('ricorrenza %s mesi: preavviso di %i giorni', (months, days) => {
    expect(adminWarningDays(months)).toBe(days);
  });

  it.each([
    ['2027-06-27', 'ok'],
    ['2027-06-28', 'in_arrivo'],
    ['2027-07-05', 'in_arrivo'],
    ['2027-07-06', 'scaduto'],
  ])('rata mensile al 05/07/2027, al %s: %s', (today, status) => {
    expect(computeAdminSchedule('2027-07-05', today, 1).status).toBe(status);
  });

  it('annuale: 30 giorni come prima', () => {
    expect(computeAdminSchedule('2027-07-05', '2027-06-05', 12).status).toBe('in_arrivo');
  });
});

describe('ricorrenza delle scadenze', () => {
  it('testi', () => {
    expect([null, 1, 2, 6, 12, 24].map(describeRecurrence)).toEqual([
      'non si ripete',
      'ogni mese',
      'ogni 2 mesi',
      'ogni 6 mesi',
      'ogni anno',
      'ogni 24 mesi',
    ]);
  });

  it("scelte dell'assicurazione; un valore diverso già salvato resta tra le scelte", () => {
    expect(insuranceRecurrenceOptions('12')).toEqual([
      { value: '12', label: 'Ogni anno' },
      { value: '6', label: 'Ogni 6 mesi' },
      { value: '3', label: 'Ogni 3 mesi' },
      { value: '1', label: 'Ogni mese' },
    ]);
    expect(insuranceRecurrenceOptions('4').map((o) => o.label)).toEqual([
      'Ogni anno',
      'Ogni 6 mesi',
      'Ogni 3 mesi',
      'Ogni mese',
      'Ogni 4 mesi',
    ]);
    expect(insuranceRecurrenceOptions('')).toHaveLength(4);
  });
});

describe('ordinamento (S5)', () => {
  it('stato, poi data più vicina, poi km che mancano; senza data in fondo', () => {
    const items = [
      { id: 'ok', status: 'ok' as const, date: '2027-01-01', kmLeft: null },
      { id: 'compl', status: 'da_completare' as const, date: null, kmLeft: null },
      { id: 'arrivo-tardi', status: 'in_arrivo' as const, date: '2027-01-10', kmLeft: null },
      { id: 'arrivo-senza-data', status: 'in_arrivo' as const, date: null, kmLeft: 500 },
      { id: 'arrivo-presto', status: 'in_arrivo' as const, date: '2026-12-20', kmLeft: null },
      { id: 'prob', status: 'probabile' as const, date: '2026-12-01', kmLeft: 100 },
      { id: 'scad', status: 'scaduto' as const, date: '2026-11-01', kmLeft: null },
    ];
    expect([...items].sort(compareDue).map((i) => i.id)).toEqual([
      'scad',
      'prob',
      'arrivo-presto',
      'arrivo-tardi',
      'arrivo-senza-data',
      'compl',
      'ok',
    ]);
  });
});

describe("auto nuova: scadenze certe dall'immatricolazione (v1.1, P47)", () => {
  it('revisione: la prima, 4 anni dopo a fine mese', () => {
    expect(newCarDue('revisione', '2026-03-10', '2026-12-09')).toBe('2030-03-31');
  });
  it('revisione: se la prima è già passata, nessuna data certa', () => {
    expect(newCarDue('revisione', '2021-03-10', '2026-12-09')).toBeNull();
  });
  it("serbatoio GPL: 10 anni dall'immatricolazione", () => {
    expect(newCarDue('serbatoio_gpl', '2026-03-10', '2026-12-09')).toBe('2036-03-10');
  });
  it('assicurazione e bollo: nessuna data (si chiedono)', () => {
    expect(newCarDue('assicurazione', '2026-03-10', '2026-12-09')).toBeNull();
    expect(newCarDue('bollo', '2026-03-10', '2026-12-09')).toBeNull();
  });
});
