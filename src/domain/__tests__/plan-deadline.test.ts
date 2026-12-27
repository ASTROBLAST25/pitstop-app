/**
 * Controllo dei moduli di piano, scadenza e "segna come fatta".
 */
import { lastBolloAmount, newDeadlineTypes, validateDeadlineDraft, validateDoneDraft, validatePaymentDraft, type AdminDeadline, type DeadlineDraft } from '../deadline';
import { canCountFromRegistration, describeInterval, validatePlanDraft, type PlanDraft } from '../plan';

describe('tipi proposti da «+ Scadenza»', () => {
  it('serbatoio GPL solo per le auto a benzina + GPL', () => {
    expect(newDeadlineTypes([], 'benzina_gpl')).toEqual(['assicurazione', 'bollo', 'revisione', 'serbatoio_gpl', 'altro']);
    expect(newDeadlineTypes([], 'benzina')).toEqual(['assicurazione', 'bollo', 'revisione', 'altro']);
    expect(newDeadlineTypes([], 'diesel')).not.toContain('serbatoio_gpl');
    expect(newDeadlineTypes([], 'altro')).not.toContain('serbatoio_gpl');
  });

  it('mancano i tipi già aperti, tranne «altro» che si può ripetere', () => {
    expect(newDeadlineTypes(['assicurazione', 'serbatoio_gpl', 'altro'], 'benzina_gpl')).toEqual([
      'bollo',
      'revisione',
      'altro',
    ]);
  });
});

const TODAY = '2026-12-07';
const READINGS = [
  { id: 'a', date: '2025-12-01', km: 186_000 },
  { id: 'b', date: '2026-12-01', km: 193_000 },
];

const PLAN: PlanDraft = {
  name: '',
  category: 'olio_filtri',
  intervalKmText: '30.000',
  intervalMonthsText: '24',
  baselineDate: '2025-03-15',
  baselineKmText: '182000',
  serviceSlot: 'parte',
  notes: '',
};

function planErrors(draft: Partial<PlanDraft>) {
  const result = validatePlanDraft({ ...PLAN, ...draft }, { today: TODAY, readings: READINGS });
  return result.ok ? {} : result.errors;
}

describe('modulo del piano', () => {
  it('valido: nome vuoto = nome della categoria', () => {
    const result = validatePlanDraft(PLAN, { today: TODAY, readings: READINGS });
    expect(result).toEqual({
      ok: true,
      value: {
        name: 'Motore',
        category: 'olio_filtri',
        intervalKm: 30_000,
        intervalMonths: 24,
        baselineDate: '2025-03-15',
        baselineKm: 182_000,
        notes: null,
        serviceSlot: 'parte',
      },
    });
  });

  it('serve almeno un intervallo', () => {
    expect(planErrors({ intervalKmText: '', intervalMonthsText: '' }).intervalKmText).toMatch('ogni quanti km');
    expect(planErrors({ intervalKmText: '', intervalMonthsText: '24' })).toEqual({});
    expect(planErrors({ intervalKmText: '0' }).intervalKmText).toBeDefined();
  });

  it('"Non lo so": senza ultima esecuzione va bene (da completare)', () => {
    expect(planErrors({ baselineDate: null, baselineKmText: '' })).toEqual({});
  });

  it('piano a km: con la data servono i km', () => {
    expect(planErrors({ baselineKmText: '' }).baselineKmText).toMatch('inserisci anche i km');
    expect(planErrors({ intervalKmText: '', baselineKmText: '' })).toEqual({});
  });

  it('km senza data: chiede la data', () => {
    expect(planErrors({ baselineDate: null }).baselineDate).toMatch('anche la data');
  });

  it('data nel futuro rifiutata', () => {
    expect(planErrors({ baselineDate: '2026-12-08' }).baselineDate).toMatch('futuro');
  });

  it('km incoerenti con le letture rifiutati', () => {
    // Il 01/12/2025 risultano 186.000 km: a marzo 2025 non possono essercene 190.000.
    expect(planErrors({ baselineKmText: '190000' }).baselineKmText).toMatch('01/12/2025');
  });

  it('km oltre i km attuali rifiutati, con il consiglio di aggiornare i km', () => {
    expect(planErrors({ baselineDate: TODAY, baselineKmText: '195000' }).baselineKmText).toMatch('Aggiorna km');
    expect(planErrors({ baselineDate: TODAY, baselineKmText: '193000' })).toEqual({});
  });

  it('testo dell’intervallo', () => {
    expect(describeInterval({ intervalKm: 15_000, intervalMonths: 12 })).toBe('ogni 15.000 km o 12 mesi');
    expect(describeInterval({ intervalKm: null, intervalMonths: 1 })).toBe('ogni 1 mese');
  });
});

const DEADLINE: DeadlineDraft = { type: 'assicurazione', title: '', date: '2027-07-05', recurrenceText: '12', notes: '' };

describe('modulo della scadenza', () => {
  it('assicurazione con ricorrenza di 6 mesi', () => {
    const result = validateDeadlineDraft({ ...DEADLINE, recurrenceText: '6' }, { today: TODAY });
    expect(result).toEqual({
      ok: true,
      value: { type: 'assicurazione', title: null, dueDate: '2027-07-05', recurrenceMonths: 6, isEstimated: false, notes: null },
    });
  });

  it('senza data = da completare', () => {
    const result = validateDeadlineDraft({ ...DEADLINE, date: null }, { today: TODAY });
    expect(result.ok && result.value.dueDate).toBeNull();
  });

  it('serbatoio GPL: dalla data di collaudo alla scadenza (+10 anni)', () => {
    const result = validateDeadlineDraft({ ...DEADLINE, type: 'serbatoio_gpl', date: '2019-09-20', recurrenceText: '' }, { today: TODAY });
    expect(result.ok && result.value).toMatchObject({ dueDate: '2029-09-20', recurrenceMonths: 120 });
    const future = validateDeadlineDraft({ ...DEADLINE, type: 'serbatoio_gpl', date: '2027-01-01' }, { today: TODAY });
    expect(future.ok).toBe(false);
  });

  it('bollo e revisione: ricorrenza fissa', () => {
    const result = validateDeadlineDraft({ ...DEADLINE, type: 'revisione', recurrenceText: '99' }, { today: TODAY });
    expect(result.ok && result.value.recurrenceMonths).toBe(24);
  });

  it('"altro": titolo obbligatorio, ricorrenza facoltativa', () => {
    const noTitle = validateDeadlineDraft({ ...DEADLINE, type: 'altro', recurrenceText: '' }, { today: TODAY });
    expect(!noTitle.ok && noTitle.errors.title).toBeTruthy();
    const ok = validateDeadlineDraft({ ...DEADLINE, type: 'altro', title: 'Telepass', recurrenceText: '' }, { today: TODAY });
    expect(ok.ok && ok.value).toMatchObject({ title: 'Telepass', recurrenceMonths: null });
  });
});

describe('modulo "segna come pagata/fatta"', () => {
  it('valido con importo', () => {
    expect(
      validateDoneDraft({ doneDate: '2026-12-01', amountText: '350,00', nextDueDate: '2027-12-05' }, { type: 'assicurazione', today: TODAY }),
    ).toEqual({ ok: true, value: { doneDate: '2026-12-01', amountCents: 35_000, nextDueDate: '2027-12-05' } });
  });

  it('prossima scadenza obbligatoria tranne per "altro", e dopo la data indicata', () => {
    const missing = validateDoneDraft({ doneDate: '2026-12-01', amountText: '', nextDueDate: null }, { type: 'bollo', today: TODAY });
    expect(missing.ok).toBe(false);
    const altro = validateDoneDraft({ doneDate: '2026-12-01', amountText: '', nextDueDate: null }, { type: 'altro', today: TODAY });
    expect(altro.ok).toBe(true);
    const before = validateDoneDraft({ doneDate: '2026-12-01', amountText: '', nextDueDate: '2026-11-01' }, { type: 'bollo', today: TODAY });
    expect(!before.ok && before.errors.nextDueDate).toBeTruthy();
  });

  it('data nel futuro rifiutata', () => {
    const result = validateDoneDraft({ doneDate: '2026-12-08', amountText: '', nextDueDate: '2027-12-08' }, { type: 'bollo', today: TODAY });
    expect(!result.ok && result.errors.doneDate).toMatch('futuro');
  });
});

describe('modulo «Modifica» dello Storico', () => {
  it('data e importo validi; importo vuoto = nessun importo', () => {
    expect(validatePaymentDraft({ doneDate: '2026-12-01', amountText: '79' }, TODAY)).toEqual({
      ok: true,
      value: { doneDate: '2026-12-01', amountCents: 7_900 },
    });
    expect(validatePaymentDraft({ doneDate: '2026-12-01', amountText: '  ' }, TODAY)).toEqual({
      ok: true,
      value: { doneDate: '2026-12-01', amountCents: null },
    });
  });

  it('data mancante o nel futuro, importo sbagliato o troppo alto', () => {
    const missing = validatePaymentDraft({ doneDate: null, amountText: '' }, TODAY);
    expect(!missing.ok && missing.errors.doneDate).toBe('Scegli la data.');
    const future = validatePaymentDraft({ doneDate: '2026-12-08', amountText: '' }, TODAY);
    expect(!future.ok && future.errors.doneDate).toMatch('futuro');
    const wrong = validatePaymentDraft({ doneDate: '2026-12-01', amountText: 'abc' }, TODAY);
    expect(!wrong.ok && wrong.errors.amountText).toMatch('non valido');
    const huge = validatePaymentDraft({ doneDate: '2026-12-01', amountText: '99999999' }, TODAY);
    expect(!huge.ok && huge.errors.amountText).toMatch('troppo alto');
  });
});

describe("«Mai fatta: conta dall'immatricolazione»", () => {
  const base = { registrationDate: '2025-06-01', intervalKm: null, intervalMonths: null, currentKm: 19_300, today: '2026-12-09' } as const;

  it("auto recente: sì per la cinghia, no per l'olio già superato", () => {
    expect(canCountFromRegistration({ ...base, intervalKm: 120_000, intervalMonths: 72 })).toBe(true);
    expect(canCountFromRegistration({ ...base, intervalKm: 15_000, intervalMonths: 12 })).toBe(false);
  });

  it('auto usata da 248.000 km: mai', () => {
    const used = { ...base, registrationDate: '2009-03-01', currentKm: 248_000 };
    expect(canCountFromRegistration({ ...used, intervalKm: 120_000, intervalMonths: 72 })).toBe(false);
    expect(canCountFromRegistration({ ...used, intervalKm: null, intervalMonths: 120 })).toBe(false);
    expect(canCountFromRegistration({ ...used, intervalKm: null, intervalMonths: 240 })).toBe(true);
  });

  it('a tempo: il giorno della scadenza va ancora bene, quello dopo no (come le Scadenze)', () => {
    const r = { ...base, registrationDate: '2025-12-09', intervalMonths: 12 };
    expect(canCountFromRegistration({ ...r, today: '2026-12-09' })).toBe(true);
    expect(canCountFromRegistration({ ...r, today: '2026-12-10' })).toBe(false);
  });

  it("a km: raggiunti i km dell'intervallo è già scaduta", () => {
    expect(canCountFromRegistration({ ...base, intervalKm: 19_301 })).toBe(true);
    expect(canCountFromRegistration({ ...base, intervalKm: 19_300 })).toBe(false);
  });

  it('senza immatricolazione o con una data futura: no', () => {
    expect(canCountFromRegistration({ ...base, registrationDate: null, intervalKm: 120_000 })).toBe(false);
    expect(canCountFromRegistration({ ...base, registrationDate: '2027-01-01', intervalKm: 120_000 })).toBe(false);
  });

  it("intervallo non ancora scritto o km sconosciuti: si giudica solo su quello che c'è", () => {
    expect(canCountFromRegistration(base)).toBe(true);
    expect(canCountFromRegistration({ ...base, currentKm: null, intervalKm: 15_000 })).toBe(true);
  });
});

describe('importo proposto per il bollo', () => {
  const paid = (amountCents: number | null, type = 'bollo') => ({ type, amountCents }) as AdminDeadline;

  it("è l'ultimo scritto, saltando le voci senza importo o a zero", () => {
    expect(lastBolloAmount([paid(null), paid(0), paid(18_540), paid(17_000)])).toBe('185,40');
  });

  it('senza un importo precedente, o per un altro tipo, non propone niente', () => {
    expect(lastBolloAmount([])).toBeNull();
    expect(lastBolloAmount([paid(null)])).toBeNull();
    expect(lastBolloAmount([paid(35_000, 'assicurazione')])).toBeNull();
  });
});
