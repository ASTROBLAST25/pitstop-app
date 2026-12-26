import {
  buildJobList,
  EMPTY_SELECTION,
  keptCategory,
  isJobTicked,
  selectionFromRecord,
  summarizeJobs,
  toggleAltro,
  toggleCategoryJob,
  togglePlanJob,
  selectionForPlan,
  type CategoryJob,
  type JobCategory,
  type JobPlan,
  defaultTyreChoice,
  NO_TYRE_CHANGE,
  tyreChoices,
} from '../jobs';

const CATS: JobCategory[] = [
  { key: 'tagliando', label: 'Tagliando', hidden: false },
  { key: 'olio_filtri', label: 'Motore', hidden: false },
  { key: 'gomme', label: 'Gomme', hidden: false },
  { key: 'freni', label: 'Freni', hidden: false },
  { key: 'batteria', label: 'Batteria', hidden: false },
  { key: 'impianto_diesel', label: 'Impianto diesel', hidden: true },
  { key: 'carrozzeria', label: 'Carrozzeria e vetri', hidden: false },
  { key: 'altro', label: 'Altro', hidden: false },
  { key: 'c_lavaggio', label: 'Lavaggio', hidden: false },
];

let pos = 0;
function plan(id: string, name: string, category: string, serviceSlot: JobPlan['serviceSlot'], extra: Partial<JobPlan> = {}): JobPlan {
  return { id, name, category, serviceSlot, active: true, position: pos++, templateItemKey: null, ...extra };
}

const PLANS: JobPlan[] = [
  plan('t', 'Tagliando', 'tagliando', 'tagliando'),
  plan('olio', 'Olio motore e filtro olio', 'olio_filtri', 'ogni'),
  plan('aria', 'Filtro aria', 'olio_filtri', 'ogni'),
  plan('candele', 'Candele', 'olio_filtri', 'alterno'),
  plan('cfreni', 'Controllo freni', 'freni', 'ogni'),
  plan('pastiglie', 'Pastiglie freni', 'freni', 'alterno'),
  plan('dischi', 'Dischi freni', 'freni', 'alterno'),
  plan('cinghia', 'Cinghia distribuzione', 'olio_filtri', 'parte'),
];

const notDue = () => false;

function categoryJob(key: string, tagliandoTicked = false): CategoryJob {
  const job = buildJobList(PLANS, CATS, tagliandoTicked).common.find((j) => j.kind === 'category' && j.category === key);
  if (!job || job.kind !== 'category') throw new Error(key);
  return job;
}

describe('buildJobList', () => {
  test('in vista i lavori comuni e Altro lavoro', () => {
    const list = buildJobList(PLANS, CATS, false);
    expect(list.common.map((j) => (j.kind === 'category' ? j.category : j.kind))).toEqual(['tagliando', 'freni', 'gomme', 'carrozzeria', 'altro']);
  });

  test('sotto il Tagliando i suoi pezzi col controllo freni; sotto Freni pastiglie e dischi', () => {
    expect(categoryJob('tagliando').headPlan?.id).toBe('t');
    expect(categoryJob('tagliando').children.map((p) => p.id)).toEqual(['olio', 'aria', 'candele', 'cfreni']);
    expect(categoryJob('freni').children.map((p) => p.id)).toEqual(['pastiglie', 'dischi']);
  });

  test('altri lavori: i pezzi del tagliando da soli, le manutenzioni a parte, le categorie senza manutenzioni', () => {
    const more = buildJobList(PLANS, CATS, false).more.map((j) => (j.kind === 'plan' ? j.plan.id : j.kind === 'category' ? j.category : 'altro'));
    expect(more).toEqual(['olio', 'aria', 'candele', 'cinghia', 'cfreni', 'batteria', 'c_lavaggio']);
  });

  test('con il Tagliando spuntato i suoi pezzi spariscono dagli altri lavori', () => {
    const more = buildJobList(PLANS, CATS, true).more.map((j) => (j.kind === 'plan' ? j.plan.id : j.kind === 'category' ? j.category : 'altro'));
    expect(more).toEqual(['cinghia', 'batteria', 'c_lavaggio']);
  });

  test('categorie nascoste escluse; Gomme nascosta sparisce', () => {
    const cats = CATS.map((c) => (c.key === 'gomme' ? { ...c, hidden: true } : c));
    const list = buildJobList(PLANS, cats, false);
    expect(list.common.some((j) => j.kind === 'category' && j.category === 'gomme')).toBe(false);
    expect(list.more.some((j) => j.kind === 'category' && j.category === 'impianto_diesel')).toBe(false);
  });

  test('senza piano del tagliando il Tagliando è una voce senza pezzi', () => {
    const job = buildJobList([], CATS, false).common[0];
    expect(job).toMatchObject({ kind: 'category', category: 'tagliando', headPlan: null, children: [] });
  });
});

describe('spunte', () => {
  test('Tagliando spunta il tagliando e i pezzi "a ogni tagliando", controllo freni compreso, senza aprire Freni', () => {
    const s = toggleCategoryJob(EMPTY_SELECTION, categoryJob('tagliando'), PLANS, notDue);
    expect(s.categories).toEqual(['tagliando']);
    expect(s.planIds.sort()).toEqual(['aria', 'cfreni', 'olio', 't']);
  });

  test('i pezzi "quando tocca" si spuntano solo se toccano', () => {
    const s = toggleCategoryJob(EMPTY_SELECTION, categoryJob('tagliando'), PLANS, (p) => p.id === 'pastiglie');
    expect(s.planIds).toContain('pastiglie');
    expect(s.planIds).not.toContain('candele');
    // Le pastiglie che toccano aprono Freni, spuntato da solo.
    expect(s.categories.sort()).toEqual(['freni', 'tagliando']);
  });

  test('togliendo il Tagliando si tolgono anche i pezzi e Freni rimasto vuoto', () => {
    const on = toggleCategoryJob(EMPTY_SELECTION, categoryJob('tagliando'), PLANS, notDue);
    const off = toggleCategoryJob(on, categoryJob('tagliando', true), PLANS, notDue);
    expect(off.categories).toEqual([]);
    expect(off.planIds).toEqual([]);
  });

  test('togliendo il Tagliando Freni resta se ha altri pezzi spuntati', () => {
    let s = toggleCategoryJob(EMPTY_SELECTION, categoryJob('tagliando'), PLANS, notDue);
    s = toggleCategoryJob(s, categoryJob('freni', true), PLANS, notDue);
    s = togglePlanJob(s, 'pastiglie');
    s = toggleCategoryJob(s, categoryJob('tagliando', true), PLANS, notDue);
    expect(s.categories).toEqual(['freni']);
    expect(s.planIds).toEqual(['pastiglie']);
  });

  test('Freni si apre senza pezzi spuntati; togliendolo si tolgono i pezzi', () => {
    let s = toggleCategoryJob(EMPTY_SELECTION, categoryJob('freni'), PLANS, notDue);
    expect(s).toEqual({ categories: ['freni'], planIds: [], altroText: '' });
    s = togglePlanJob(s, 'pastiglie');
    s = toggleCategoryJob(s, categoryJob('freni'), PLANS, notDue);
    expect(s.planIds).toEqual([]);
    expect(isJobTicked(s, categoryJob('freni'))).toBe(false);
  });
});

describe('summarizeJobs', () => {
  const summary = (s: typeof EMPTY_SELECTION, tagliandoTicked = s.categories.includes('tagliando')) =>
    summarizeJobs(buildJobList(PLANS, CATS, tagliandoTicked), s, PLANS);

  test('niente spuntato: nessuna categoria', () => {
    expect(summary(EMPTY_SELECTION)).toEqual({ category: null, title: '', planIds: [] });
  });

  test('Tagliando + Pastiglie: titolo senza il controllo freni già fatto col tagliando', () => {
    let s = toggleCategoryJob(EMPTY_SELECTION, categoryJob('tagliando'), PLANS, notDue);
    s = toggleCategoryJob(s, categoryJob('freni', true), PLANS, notDue);
    s = togglePlanJob(s, 'pastiglie');
    const r = summary(s);
    expect(r.title).toBe('Tagliando + Pastiglie freni');
    expect(r.category).toBe('tagliando');
    expect(r.planIds.sort()).toEqual(['aria', 'cfreni', 'olio', 'pastiglie', 't']);
  });

  test('solo il tagliando', () => {
    const s = toggleCategoryJob(EMPTY_SELECTION, categoryJob('tagliando'), PLANS, notDue);
    expect(summary(s).title).toBe('Tagliando');
  });

  test('Freni senza pezzi si chiama Freni; con due pezzi, i loro nomi', () => {
    let s = toggleCategoryJob(EMPTY_SELECTION, categoryJob('freni'), PLANS, notDue);
    expect(summary(s)).toMatchObject({ title: 'Freni', category: 'freni' });
    s = togglePlanJob(togglePlanJob(s, 'pastiglie'), 'dischi');
    expect(summary(s).title).toBe('Pastiglie freni + Dischi freni');
  });

  test('solo il controllo freni, dagli altri lavori', () => {
    const s = togglePlanJob(EMPTY_SELECTION, 'cfreni');
    expect(summary(s)).toEqual({ category: 'freni', title: 'Controllo freni', planIds: ['cfreni'] });
  });

  test('Carrozzeria e Altro lavoro: nessuna manutenzione, Altro per ultimo', () => {
    let s = toggleAltro(EMPTY_SELECTION);
    s = { ...s, altroText: 'Lampadina anabbagliante' };
    s = toggleCategoryJob(s, categoryJob('carrozzeria'), PLANS, notDue);
    expect(summary(s)).toEqual({ category: 'carrozzeria', title: 'Carrozzeria e vetri + Lampadina anabbagliante', planIds: [] });
  });

  test('solo olio, dagli altri lavori: categoria olio e filtri', () => {
    const s = togglePlanJob(EMPTY_SELECTION, 'olio');
    expect(summary(s)).toEqual({ category: 'olio_filtri', title: 'Olio motore e filtro olio', planIds: ['olio'] });
  });

  test('titolo lungo accorciato a 80 caratteri', () => {
    const s = { ...toggleAltro(EMPTY_SELECTION), altroText: 'x'.repeat(100) };
    expect(summary(s).title).toHaveLength(80);
  });
});

describe('selectionFromRecord', () => {
  test('un intervento salvato col nuovo modulo torna con le stesse spunte', () => {
    let s = toggleCategoryJob(EMPTY_SELECTION, categoryJob('tagliando'), PLANS, notDue);
    s = toggleCategoryJob(s, categoryJob('freni', true), PLANS, notDue);
    s = togglePlanJob(s, 'pastiglie');
    s = { ...toggleAltro(s), altroText: 'Spazzole' };
    const saved = summarizeJobs(buildJobList(PLANS, CATS, true), s, PLANS);
    const back = selectionFromRecord({ category: saved.category as string, title: saved.title }, saved.planIds, PLANS, CATS);
    expect(back.categories.sort()).toEqual(['altro', 'freni', 'tagliando']);
    expect(back.planIds.sort()).toEqual(saved.planIds.sort());
    expect(back.altroText).toBe('Spazzole');
  });

  test('un tagliando salvato prima torna senza Freni: il controllo freni è sotto il Tagliando', () => {
    const back = selectionFromRecord({ category: 'tagliando', title: 'Tagliando' }, ['t', 'olio', 'aria', 'cfreni'], PLANS, CATS);
    expect(back).toEqual({ categories: ['tagliando'], planIds: ['t', 'olio', 'aria', 'cfreni'], altroText: '' });
  });

  test('il solo controllo freni salvato prima (sotto Freni) torna dagli altri lavori, senza Altro', () => {
    const back = selectionFromRecord({ category: 'freni', title: 'Controllo freni' }, ['cfreni'], PLANS, CATS);
    expect(back).toEqual({ categories: [], planIds: ['cfreni'], altroText: '' });
  });

  test('un vecchio "Freni" con tre pezzi torna senza Altro lavoro', () => {
    const back = selectionFromRecord({ category: 'freni', title: 'Freni' }, ['cfreni', 'pastiglie', 'dischi'], PLANS, CATS);
    expect(back).toEqual({ categories: ['freni'], planIds: ['cfreni', 'pastiglie', 'dischi'], altroText: '' });
  });

  test('senza Altro, nessun testo', () => {
    const back = selectionFromRecord({ category: 'carrozzeria', title: 'Carrozzeria e vetri' }, [], PLANS, CATS);
    expect(back).toEqual({ categories: ['carrozzeria'], planIds: [], altroText: '' });
  });

  test('un intervento di prima con la sua descrizione la tiene in Altro lavoro', () => {
    const back = selectionFromRecord({ category: 'carrozzeria', title: 'Riparato paraurti' }, [], PLANS, CATS);
    expect(back.categories.sort()).toEqual(['altro', 'carrozzeria']);
    expect(back.altroText).toBe('Riparato paraurti');
  });

  test('categoria Altro col nome "Altro": testo vuoto', () => {
    const back = selectionFromRecord({ category: 'altro', title: 'Altro' }, [], PLANS, CATS);
    expect(back).toEqual({ categories: ['altro'], planIds: [], altroText: '' });
  });

  test('categoria senza manutenzioni (Batteria)', () => {
    const back = selectionFromRecord({ category: 'batteria', title: 'Batteria' }, [], PLANS, CATS);
    expect(back).toEqual({ categories: ['batteria'], planIds: [], altroText: '' });
  });

  describe('Altro lavoro con «Ricordamelo di nuovo»: la scadenza nuova è un lavoro di categoria Altro', () => {
    const withReminder = [...PLANS, plan('rabb', 'Rabbocco AdBlue', 'altro', 'parte')];

    test('torna con la sola scadenza spuntata, senza «Altro lavoro» vuoto', () => {
      const back = selectionFromRecord({ category: 'altro', title: 'Rabbocco AdBlue' }, ['rabb'], withReminder, CATS);
      expect(back).toEqual({ categories: [], planIds: ['rabb'], altroText: '' });
      expect(summarizeJobs(buildJobList(withReminder, CATS, false), back, withReminder)).toEqual({
        category: 'altro',
        title: 'Rabbocco AdBlue',
        planIds: ['rabb'],
      });
    });

    test('un testo in più resta in «Altro lavoro»', () => {
      const back = selectionFromRecord({ category: 'altro', title: 'Rabbocco AdBlue + Lampadina' }, ['rabb'], withReminder, CATS);
      expect(back).toEqual({ categories: ['altro'], planIds: ['rabb'], altroText: 'Lampadina' });
    });

    test('insieme a Carrozzeria torna uguale', () => {
      const back = selectionFromRecord({ category: 'carrozzeria', title: 'Carrozzeria e vetri + Rabbocco AdBlue' }, ['rabb'], withReminder, CATS);
      expect(back).toEqual({ categories: ['carrozzeria'], planIds: ['rabb'], altroText: '' });
    });
  });
});

describe('gomme montate (v1.1)', () => {
  const winter = { id: 'w', type: 'gomme_invernali' as const, dueDate: '2027-11-15' };
  const summer = { id: 's', type: 'gomme_estive' as const, dueDate: '2027-05-15' };

  it('propone prima le gomme che vanno montate prima, poi "No, altro lavoro"', () => {
    expect(tyreChoices([winter, summer])).toEqual([
      { value: 's', label: 'Montate le estive' },
      { value: 'w', label: 'Montate le invernali' },
      { value: NO_TYRE_CHANGE, label: 'No, altro lavoro' },
    ]);
    expect(defaultTyreChoice([winter, summer])).toBe('s');
  });

  it('senza scadenze delle gomme (4 stagioni) non chiede niente', () => {
    expect(tyreChoices([])).toEqual([]);
    expect(defaultTyreChoice([])).toBe(NO_TYRE_CHANGE);
  });
});

describe('selectionForPlan («Ho fatto questo lavoro»)', () => {
  const list = buildJobList(PLANS, CATS, false);

  test('il tagliando: Tagliando con i pezzi di ogni volta', () => {
    const s = selectionForPlan(list, PLANS, 't', notDue);
    expect(s.categories).toEqual(['tagliando']);
    expect([...s.planIds].sort()).toEqual(['aria', 'cfreni', 'olio', 't']);
  });

  test('un pezzo del tagliando: solo quel pezzo, spuntato, in «Altri lavori»', () => {
    const s = selectionForPlan(list, PLANS, 'aria', notDue);
    expect(s.categories).toEqual([]);
    expect(s.planIds).toEqual(['aria']);
    const job = list.more.find((j) => j.kind === 'plan' && j.plan.id === 'aria');
    expect(job && isJobTicked(s, job)).toBe(true);
    expect(summarizeJobs(list, s, PLANS)).toEqual({ category: 'olio_filtri', title: 'Filtro aria', planIds: ['aria'] });
  });

  test('il controllo freni del tagliando: solo lui', () => {
    expect(selectionForPlan(list, PLANS, 'cfreni', notDue)).toEqual({ ...EMPTY_SELECTION, planIds: ['cfreni'] });
  });

  test('un pezzo dei Freni: Freni aperto con quel pezzo', () => {
    const s = selectionForPlan(list, PLANS, 'pastiglie', notDue);
    expect(s.categories).toEqual(['freni']);
    expect(s.planIds).toEqual(['pastiglie']);
  });

  test('un lavoro a sé: solo lui', () => {
    expect(selectionForPlan(list, PLANS, 'cinghia', notDue)).toEqual({ ...EMPTY_SELECTION, planIds: ['cinghia'] });
  });
});

describe('Revisione e collaudo del serbatoio tra gli altri lavori (P82)', () => {
  const DEADLINE_JOBS = ['revisione', 'serbatoio_gpl'] as const;

  test('in fondo agli altri lavori, solo se richiesti', () => {
    const more = buildJobList(PLANS, CATS, false, DEADLINE_JOBS).more;
    expect(more.slice(-2).map((j) => (j.kind === 'category' ? [j.category, j.label] : j.kind))).toEqual([
      ['revisione', 'Revisione'],
      ['serbatoio_gpl', 'Collaudo serbatoio GPL'],
    ]);
    expect(buildJobList(PLANS, CATS, false).more.some((j) => j.kind === 'category' && j.category === 'revisione')).toBe(false);
  });

  test('spuntata, dà la categoria e il titolo dell\'intervento', () => {
    const list = buildJobList(PLANS, CATS, false, ['revisione']);
    const job = list.more.find((j): j is CategoryJob => j.kind === 'category' && j.category === 'revisione');
    if (!job) throw new Error('revisione');
    const sel = toggleCategoryJob(EMPTY_SELECTION, job, PLANS, notDue);
    expect(summarizeJobs(list, sel, PLANS)).toEqual({ category: 'revisione', title: 'Revisione', planIds: [] });
  });

  test('insieme ad altri lavori la categoria resta quella del primo', () => {
    const list = buildJobList(PLANS, CATS, false, ['revisione']);
    const sel = { ...EMPTY_SELECTION, categories: ['carrozzeria', 'revisione'] };
    expect(summarizeJobs(list, sel, PLANS).title).toBe('Carrozzeria e vetri + Revisione');
  });

  test('riaprendo l\'intervento con Modifica, è spuntata senza Altro lavoro', () => {
    expect(selectionFromRecord({ category: 'revisione', title: 'Revisione' }, [], PLANS, CATS, ['revisione'])).toEqual({
      categories: ['revisione'],
      planIds: [],
      altroText: '',
    });
    expect(
      selectionFromRecord({ category: 'serbatoio_gpl', title: 'Collaudo serbatoio GPL' }, [], PLANS, CATS, DEADLINE_JOBS),
    ).toEqual({ categories: ['serbatoio_gpl'], planIds: [], altroText: '' });
  });
});

describe('Candele e cinghia nel gruppo «Motore» (26/12/2026)', () => {
  const MOTOR = ['candele', 'distribuzione'] as const;
  // Un'auto con il solo olio in «Motore»: niente scadenza di candele e cinghia.
  const OIL = PLANS.filter((p) => p.id !== 'candele' && p.id !== 'cinghia');
  const names = (plans: readonly JobPlan[], motor: readonly ('candele' | 'distribuzione')[] = MOTOR) =>
    buildJobList(plans, CATS, false, [], motor).more.map((j) => (j.kind === 'plan' ? j.plan.id : j.kind === 'category' ? j.label : 'altro'));
  /** Apre l'intervento con Modifica e lo salva senza toccare le spunte. */
  const reopen = (record: { category: string; title: string }, linked: string[], plans: readonly JobPlan[], motor: readonly ('candele' | 'distribuzione')[] = MOTOR) => {
    const start = selectionFromRecord(record, linked, plans, CATS, [], motor);
    const saved = summarizeJobs(buildJobList(plans, CATS, start.categories.includes('tagliando'), [], motor), start, plans);
    return { start, saved: { category: keptCategory(record, start, start) ?? saved.category, title: saved.title } };
  };

  test('si vedono se l\'auto non ha la loro scadenza, dopo le scadenze', () => {
    expect(names(OIL)).toEqual(['olio', 'aria', 'cfreni', 'Candele', 'Cinghia di distribuzione', 'Batteria', 'Lavaggio']);
    expect(names([])).toEqual(['Motore', 'Candele', 'Cinghia di distribuzione', 'Batteria', 'Lavaggio']);
    expect(names(OIL, ['distribuzione'])).not.toContain('Candele');
  });

  test('non si vedono se la scadenza c\'è, dalla voce consigliata o dal nome', () => {
    expect(names(PLANS)).not.toContain('Candele');
    expect(names(PLANS)).not.toContain('Cinghia di distribuzione');
    expect(names([...OIL, plan('x', 'Accensione', 'c_lavaggio', 'parte', { templateItemKey: 'candele' })])).not.toContain('Candele');
    // Le candelette non sono le candele, la cinghia servizi non è la distribuzione.
    const others = [...OIL, plan('y', 'Candelette', 'olio_filtri', 'parte'), plan('z', 'Controllo cinghia servizi', 'olio_filtri', 'parte')];
    expect(names(others)).toEqual(expect.arrayContaining(['Candele', 'Cinghia di distribuzione']));
  });

  test('spuntata, l\'intervento va in «Motore»', () => {
    const list = buildJobList(OIL, CATS, false, [], MOTOR);
    expect(summarizeJobs(list, { ...EMPTY_SELECTION, categories: ['candele'] }, OIL)).toEqual({
      category: 'olio_filtri',
      title: 'Candele',
      planIds: [],
    });
  });

  test.each([
    ['Candele', []],
    ['Cinghia di distribuzione', []],
    ['Candele + Cinghia di distribuzione', []],
    ['Olio motore e filtro olio + Candele', ['olio']],
    ['Candele + Lampadina', []],
  ])('«%s» si riapre con le sue spunte e si salva uguale', (title, linked) => {
    const { start, saved } = reopen({ category: 'olio_filtri', title }, linked as string[], OIL);
    expect(saved).toEqual({ category: 'olio_filtri', title });
    expect(start.altroText).toBe(title.includes('Lampadina') ? 'Lampadina' : '');
  });

  test.each([
    ['con il vecchio nome del gruppo', 'Distribuzione e cinghie', OIL, MOTOR],
    ['con una descrizione libera', 'Cambio candele', OIL, MOTOR],
    ['senza scadenze', 'Cambio candele', [], MOTOR],
    ['con la scadenza aggiunta dopo', 'Candele', PLANS, MOTOR],
    ['su un\'auto a cui la voce non serve', 'Candele', OIL, []],
  ] as const)('un intervento spostato in «Motore» %s si salva uguale', (_, title, plans, motor) => {
    const { saved } = reopen({ category: 'olio_filtri', title }, [], plans, motor);
    expect(saved).toEqual({ category: 'olio_filtri', title });
  });

  test('con la scadenza aggiunta dopo e l\'olio collegato non resta una spunta che non si vede', () => {
    const { start, saved } = reopen({ category: 'olio_filtri', title: 'Olio motore e filtro olio + Candele' }, ['olio'], PLANS);
    expect(start).toEqual({ categories: ['altro'], planIds: ['olio'], altroText: 'Candele' });
    expect(saved.title).toBe('Olio motore e filtro olio + Candele');
  });

  test('cambiando le spunte vale il gruppo nuovo; gli altri gruppi non cambiano', () => {
    const record = { category: 'olio_filtri' };
    const start = { categories: ['altro'], planIds: [], altroText: 'Cambio candele' };
    expect(keptCategory(record, start, { ...start, altroText: 'Candele NGK' })).toBe('olio_filtri');
    expect(keptCategory(record, start, { ...start, categories: ['carrozzeria'] })).toBeNull();
    expect(keptCategory({ category: 'batteria' }, start, start)).toBeNull();
  });
});
