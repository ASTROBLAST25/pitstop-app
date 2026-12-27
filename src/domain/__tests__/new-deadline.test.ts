import { EMPTY_OTHER, newDeadlineCatalog, validateOtherDraft, type CatalogPlan } from '../new-deadline';

const PARTS = { timingDrive: 'cinghia' as const, hasAdblue: false };
const TODAY = '2026-12-17';

function plan(id: string, name: string, templateItemKey: string | null, serviceSlot: CatalogPlan['serviceSlot'] = 'parte'): CatalogPlan {
  return { id, name, category: 'altro', templateItemKey, serviceSlot, intervalKm: null, intervalMonths: 12, icon: null };
}

describe('newDeadlineCatalog', () => {
  test('auto senza niente: tutte da aggiungere, prima quelle con la data', () => {
    const items = newDeadlineCatalog({ fuel: 'benzina', parts: PARTS, openDeadlines: [], plans: [] });
    expect(items.slice(0, 4).map((i) => i.label)).toEqual(['Assicurazione', 'Bollo', 'Revisione', 'Cambio gomme']);
    expect(items.every((i) => i.existing === null && i.add !== null)).toBe(true);
    expect(items.find((i) => i.key === 'bollo')?.add).toEqual({ kind: 'deadline', tipo: 'bollo' });
    expect(items.find((i) => i.key === 'piano-tagliando')?.add).toEqual({ kind: 'plan', consigliata: 'tagliando' });
    expect(items.some((i) => i.key === 'serbatoio_gpl')).toBe(false);
  });

  test('il serbatoio GPL solo per benzina + GPL', () => {
    const items = newDeadlineCatalog({ fuel: 'benzina_gpl', parts: PARTS, openDeadlines: [], plans: [] });
    expect(items.map((i) => i.key)).toContain('serbatoio_gpl');
  });

  test('quelle già presenti restano in lista e aprono la scadenza che c\'è', () => {
    const items = newDeadlineCatalog({
      fuel: 'benzina',
      parts: PARTS,
      openDeadlines: [{ id: 'd-bollo', type: 'bollo', title: null }],
      plans: [plan('p-t', 'Tagliando', null, 'tagliando'), plan('p-c', 'Cinghia di distribuzione', 'distribuzione')],
    });
    expect(items.find((i) => i.key === 'bollo')).toMatchObject({ existing: { kind: 'deadline', id: 'd-bollo' }, add: null, caption: null });
    expect(items.find((i) => i.key === 'piano-tagliando')).toMatchObject({ existing: { kind: 'plan', id: 'p-t' } });
    expect(items.find((i) => i.key === 'piano-distribuzione')).toMatchObject({ existing: { kind: 'plan', id: 'p-c' } });
    expect(items.find((i) => i.key === 'assicurazione')?.existing).toBeNull();
  });

  test('cambio gomme già presente solo con invernali ed estive', () => {
    const one = newDeadlineCatalog({ fuel: 'benzina', parts: PARTS, openDeadlines: [{ id: 'g1', type: 'gomme_invernali', title: null }], plans: [] });
    expect(one.find((i) => i.key === 'cambio_gomme')?.existing).toBeNull();
    const both = newDeadlineCatalog({
      fuel: 'benzina',
      parts: PARTS,
      openDeadlines: [
        { id: 'g1', type: 'gomme_invernali', title: null },
        { id: 'g2', type: 'gomme_estive', title: null },
      ],
      plans: [],
    });
    expect(both.find((i) => i.key === 'cambio_gomme')?.existing).toEqual({ kind: 'deadline', id: 'g1' });
  });

  test('le scadenze create a mano e gli «Altro» con la data compaiono in fondo come già presenti', () => {
    const items = newDeadlineCatalog({
      fuel: 'benzina',
      parts: PARTS,
      openDeadlines: [{ id: 'a1', type: 'altro', title: 'Abbonamento autostrada' }],
      plans: [plan('m1', 'Lavaggio sottoscocca', null)],
    });
    const last = items.slice(-2);
    expect(last.map((i) => [i.label, i.existing?.id])).toEqual([
      ['Lavaggio sottoscocca', 'm1'],
      ['Abbonamento autostrada', 'a1'],
    ]);
  });

  test('la vecchia voce «punterie» vale come il controllo valvole (auto a GPL)', () => {
    const items = newDeadlineCatalog({ fuel: 'benzina_gpl', parts: PARTS, openDeadlines: [], plans: [plan('v', 'Controllo punterie', 'punterie')] });
    expect(items.find((i) => i.key === 'piano-valvole')?.existing).toEqual({ kind: 'plan', id: 'v' });
    expect(items.some((i) => i.key === 'mio-v')).toBe(false);
  });
});

describe('validateOtherDraft («Altro…»)', () => {
  const opts = { today: TODAY, readings: [] };

  test('«ogni tot»: il gruppo scelto va nel lavoro; senza scelta è Altro', () => {
    const base = { ...EMPTY_OTHER, name: 'Filtro', when: 'ripete' as const, intervalMonthsText: '12' };
    expect(validateOtherDraft(base, opts)).toMatchObject({ ok: true, value: { category: 'altro' } });
    expect(validateOtherDraft({ ...base, category: 'freni' }, opts)).toMatchObject({ ok: true, value: { category: 'freni' } });
  });

  test('vuoto: chiede il nome e quando', () => {
    const r = validateOtherDraft(EMPTY_OTHER, opts);
    expect(r).toEqual({ ok: false, errors: { name: 'Scrivi cosa vuoi ricordare.', when: 'Scegli quando te la ricordo.' } });
  });

  test('un giorno preciso: scadenza «Altro» con il titolo, la data e la ricorrenza', () => {
    const r = validateOtherDraft({ ...EMPTY_OTHER, name: ' Abbonamento autostrada ', when: 'giorno', date: '2027-03-01', repeatMonthsText: '12' }, opts);
    expect(r).toMatchObject({ ok: true, kind: 'deadline', value: { type: 'altro', title: 'Abbonamento autostrada', dueDate: '2027-03-01', recurrenceMonths: 12 } });
  });

  test('un giorno preciso senza data: va bene, resta da completare', () => {
    const r = validateOtherDraft({ ...EMPTY_OTHER, name: 'Abbonamento', when: 'giorno' }, opts);
    expect(r).toMatchObject({ ok: true, kind: 'deadline', value: { dueDate: null } });
  });

  test('ogni tot: scadenza a km o a tempo nel gruppo Altro', () => {
    const r = validateOtherDraft({ ...EMPTY_OTHER, name: 'Filtro abitacolo', when: 'ripete', intervalMonthsText: '12', intervalKmText: '15.000' }, opts);
    expect(r).toMatchObject({
      ok: true,
      kind: 'plan',
      value: { name: 'Filtro abitacolo', category: 'altro', intervalMonths: 12, intervalKm: 15000, serviceSlot: 'parte', baselineDate: null },
    });
  });

  test('ogni tot senza mesi né km: errore chiaro', () => {
    const r = validateOtherDraft({ ...EMPTY_OTHER, name: 'Filtro', when: 'ripete' }, opts);
    expect(r).toEqual({ ok: false, errors: { intervalMonthsText: 'Scrivi ogni quanti mesi, ogni quanti km, o entrambi.' } });
  });

  test('ogni tot a km con l\'ultima volta: servono anche i km di quel giorno', () => {
    const r = validateOtherDraft({ ...EMPTY_OTHER, name: 'Filtro', when: 'ripete', intervalKmText: '15000', lastDate: '2026-06-01' }, opts);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.errors.lastKmText).toBe('Si ripete a km: inserisci anche i km di quel giorno.');
  });

  test('valori sbagliati: mesi a zero, data nel futuro', () => {
    const zero = validateOtherDraft({ ...EMPTY_OTHER, name: 'X', when: 'ripete', intervalMonthsText: '0' }, opts);
    expect(!zero.ok && zero.errors.intervalMonthsText).toMatch(/Mesi non validi/);
    const future = validateOtherDraft({ ...EMPTY_OTHER, name: 'X', when: 'ripete', intervalMonthsText: '6', lastDate: '2027-01-01' }, opts);
    expect(!future.ok && future.errors.lastDate).toBe('La data non può essere nel futuro.');
  });
});
