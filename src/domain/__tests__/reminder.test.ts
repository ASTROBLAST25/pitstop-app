import { buildJobList, EMPTY_SELECTION, type JobCategory, type JobPlan, type JobSelection } from '../jobs';
import { EMPTY_REMINDER, reminderTargets, validateReminders } from '../reminder';

const CATS: JobCategory[] = [
  { key: 'tagliando', label: 'Tagliando', hidden: false },
  { key: 'olio_filtri', label: 'Olio e filtri', hidden: false },
  { key: 'gomme', label: 'Gomme', hidden: false },
  { key: 'freni', label: 'Freni', hidden: false },
  { key: 'batteria', label: 'Batteria', hidden: false },
  { key: 'carrozzeria', label: 'Carrozzeria e vetri', hidden: false },
  { key: 'altro', label: 'Altro', hidden: false },
];

const PLANS: JobPlan[] = [
  { id: 't', name: 'Tagliando', category: 'tagliando', serviceSlot: 'tagliando', active: true, position: 0, templateItemKey: null },
  { id: 'olio', name: 'Olio motore', category: 'olio_filtri', serviceSlot: 'ogni', active: true, position: 1, templateItemKey: null },
  { id: 'pastiglie', name: 'Pastiglie freni', category: 'freni', serviceSlot: 'alterno', active: true, position: 2, templateItemKey: null },
];

const LIST = buildJobList(PLANS, CATS, false);
const TODAY = '2026-12-17';

function sel(categories: string[], altroText = '', planIds: string[] = []): JobSelection {
  return { ...EMPTY_SELECTION, categories, altroText, planIds };
}

test('Candele (26/12/2026): la scadenza nuova va in «Motore» con la sua icona', () => {
  const targets = reminderTargets(buildJobList(PLANS, CATS, false, [], ['candele']), sel(['candele']));
  expect(targets).toEqual([{ key: 'candele', name: 'Candele', category: 'olio_filtri', icon: 'spark_plug' }]);
  const result = validateReminders(targets, { candele: { on: true, monthsText: '24', kmText: '' } }, '2026-12-26');
  expect(result).toMatchObject({ ok: true, plans: [{ name: 'Candele', category: 'olio_filtri', icon: 'spark_plug', intervalMonths: 24 }] });
});

describe('reminderTargets', () => {
  test('nessuna voce spuntata: niente «Ricordamelo di nuovo»', () => {
    expect(reminderTargets(LIST, EMPTY_SELECTION)).toEqual([]);
  });

  test('Altro lavoro e i gruppi senza scadenze (Carrozzeria, Batteria) sì', () => {
    const targets = reminderTargets(LIST, sel(['carrozzeria', 'batteria', 'altro'], ' Lampadina '));
    expect(targets).toEqual([
      { key: 'carrozzeria', name: 'Carrozzeria e vetri', category: 'carrozzeria' },
      { key: 'batteria', name: 'Batteria', category: 'batteria' },
      { key: 'altro', name: 'Lampadina', category: 'altro' },
    ]);
  });

  test('Tagliando, Gomme e i gruppi che hanno già scadenze (Freni) no', () => {
    expect(reminderTargets(LIST, sel(['tagliando', 'gomme', 'freni'], '', ['t', 'pastiglie']))).toEqual([]);
  });

  test('una scadenza spuntata da sola (olio) non chiede niente: riparte da sola', () => {
    expect(reminderTargets(LIST, sel([], '', ['olio']))).toEqual([]);
  });
});

describe('validateReminders', () => {
  const targets = reminderTargets(LIST, sel(['batteria', 'altro'], 'Filtro abitacolo'));

  test('casella non spuntata: nessuna scadenza da creare', () => {
    expect(validateReminders(targets, { altro: { ...EMPTY_REMINDER, monthsText: '12' } }, TODAY)).toEqual({ ok: true, plans: [] });
  });

  test('solo i mesi: scadenza a tempo, a parte, senza data di partenza', () => {
    const result = validateReminders(targets, { altro: { on: true, monthsText: '12', kmText: '' } }, TODAY);
    expect(result).toEqual({
      ok: true,
      plans: [
        {
          name: 'Filtro abitacolo',
          category: 'altro',
          intervalKm: null,
          intervalMonths: 12,
          baselineDate: null,
          baselineKm: null,
          serviceSlot: 'parte',
          notes: null,
        },
      ],
    });
  });

  test('mesi e km insieme, con il punto delle migliaia', () => {
    const result = validateReminders(targets, { batteria: { on: true, monthsText: '48', kmText: '60.000' } }, TODAY);
    expect(result.ok && result.plans[0]).toMatchObject({ name: 'Batteria', category: 'batteria', intervalKm: 60000, intervalMonths: 48 });
  });

  test('spuntata ma vuota: errore sotto quella voce', () => {
    const result = validateReminders(targets, { batteria: { on: true, monthsText: '', kmText: ' ' } }, TODAY);
    expect(result).toEqual({ ok: false, errors: { batteria: 'Scrivi tra quanti mesi, tra quanti km, o entrambi.' } });
  });

  test('valori sbagliati: zero mesi, lettere nei km', () => {
    const zero = validateReminders(targets, { altro: { on: true, monthsText: '0', kmText: '' } }, TODAY);
    expect(zero.ok).toBe(false);
    expect(!zero.ok && zero.errors.altro).toMatch(/Mesi non validi/);
    const letters = validateReminders(targets, { altro: { on: true, monthsText: '', kmText: 'tanti' } }, TODAY);
    expect(!letters.ok && letters.errors.altro).toMatch(/Km non validi/);
  });

  test('una voce non più spuntata non conta, anche se la casella era accesa', () => {
    const onlyAltro = reminderTargets(LIST, sel(['altro'], 'Tergicristalli'));
    const result = validateReminders(onlyAltro, { batteria: { on: true, monthsText: '', kmText: '' } }, TODAY);
    expect(result).toEqual({ ok: true, plans: [] });
  });
});

test('Revisione e collaudo del serbatoio: niente «Ricordamelo di nuovo», hanno già la loro scadenza (P82)', () => {
  const list = buildJobList(PLANS, CATS, false, ['revisione', 'serbatoio_gpl']);
  expect(reminderTargets(list, sel(['revisione', 'serbatoio_gpl', 'batteria']))).toEqual([
    { key: 'batteria', name: 'Batteria', category: 'batteria' },
  ]);
});
