/** Test: scheda Scadenze con «Prossima», «Poi» e la riga "senza data" (v1.1, SPEC.md P49). Solo calcoli. */
import { dueLayout, isNear, nextDueSummary, undatedText, type NextDue } from '../dues';

const TODAY = '2026-12-09';

function item(kind: NextDue['kind'], id: string, status: NextDue['status'], date: string | null = null): NextDue {
  return { kind, id, status, date, kmLeft: null } as unknown as NextDue;
}
const ids = (list: NextDue[]) => list.map((d) => d.id);

describe('dueLayout', () => {
  test('prossima la più urgente; le altre scadute a parte; poi per data; senza data fuori', () => {
    // In ordine di urgenza, come grouped.
    const l = dueLayout([
      item('piano', 'a', 'scaduto', '2026-11-01'),
      item('scadenza', 'b', 'scaduto', '2026-12-01'),
      item('piano', 'c', 'probabile', '2026-12-05'),
      item('tagliando', 't', 'in_arrivo', '2026-12-20'),
      item('piano', 'x', 'da_completare'),
      item('scadenza', 'e', 'ok', '2027-04-15'),
      item('scadenza', 'd', 'ok', '2027-01-31'),
    ]);
    expect(l.next?.id).toBe('a');
    expect(ids(l.overdue)).toEqual(['b', 'c']);
    expect(ids(l.later)).toEqual(['t', 'd', 'e']);
  });

  test('la prossima non scaduta: nessuna "altre scadute"; le voci a km senza data in fondo a «Poi»', () => {
    const l = dueLayout([
      item('scadenza', 'a', 'in_arrivo', '2026-12-17'),
      item('piano', 'k', 'ok'),
      item('piano', 'b', 'ok', '2027-03-01'),
    ]);
    expect(l.next?.id).toBe('a');
    expect(l.overdue).toEqual([]);
    expect(ids(l.later)).toEqual(['b', 'k']);
  });

  test('il tagliando senza data va dopo tutte le altre in «Poi», mai come prossima (P50)', () => {
    const l = dueLayout([
      item('tagliando', 't', 'da_completare'),
      item('scadenza', 'a', 'ok', '2027-04-15'),
      item('piano', 'k', 'ok'),
      item('scadenza', 'b', 'ok', '2027-05-01'),
    ]);
    expect(l.next?.id).toBe('a');
    expect(ids(l.later)).toEqual(['b', 'k', 't']);
  });

  test('tutto senza data: niente prossima; il tagliando senza data resta in «Poi» (P50)', () => {
    expect(ids(dueLayout([item('tagliando', 't', 'da_completare')]).later)).toEqual(['t']);
    expect(dueLayout([item('tagliando', 't', 'da_completare')]).next).toBeNull();
    expect(dueLayout([])).toEqual({ next: null, overdue: [], later: [] });
  });

  test('il pulsante solo se è vicina', () => {
    expect(isNear(item('scadenza', 'a', 'scaduto'))).toBe(true);
    expect(isNear(item('scadenza', 'a', 'probabile'))).toBe(true);
    expect(isNear(item('scadenza', 'a', 'in_arrivo'))).toBe(true);
    expect(isNear(item('scadenza', 'a', 'ok'))).toBe(false);
  });
});

describe('undatedText', () => {
  test('voci; testo per manutenzioni, scadenze o entrambe', () => {
    expect(undatedText({ plans: 0, deadlines: 0 })).toBeNull();
    // Con una voce sola il testo è al singolare (scelta dell'utente del 13/12/2026).
    expect(undatedText({ plans: 1, deadlines: 0 })).toEqual({ title: '1 voce senza data', caption: "Dimmi quando l'hai fatta l'ultima volta" });
    expect(undatedText({ plans: 2, deadlines: 0 })).toEqual({ title: '2 voci senza data', caption: "Dimmi quando le hai fatte l'ultima volta" });
    expect(undatedText({ plans: 0, deadlines: 1 })).toEqual({ title: '1 voce senza data', caption: 'Dimmi quando scade' });
    expect(undatedText({ plans: 0, deadlines: 3 })).toEqual({ title: '3 voci senza data', caption: 'Dimmi quando scadono' });
    expect(undatedText({ plans: 2, deadlines: 1 })?.caption).toBe("Dimmi quando le hai fatte l'ultima volta e quando scadono");
  });
});

describe('nextDueSummary', () => {
  test('scadenza amministrativa: quanto manca e la data; stimata', () => {
    const due = {
      kind: 'scadenza',
      id: 'x',
      status: 'ok',
      deadline: { type: 'assicurazione', dueDate: '2026-12-17', isEstimated: false },
    } as unknown as NextDue;
    expect(nextDueSummary(due, TODAY)).toBe('tra 8 giorni · 17/12/2026');
    const est = { ...due, deadline: { type: 'bollo', dueDate: '2027-01-31', isEstimated: true } } as unknown as NextDue;
    expect(nextDueSummary(est, TODAY)).toBe('tra 53 giorni · 31/01/2027 (stimata)');
  });

  test('manutenzione senza data', () => {
    const due = { kind: 'piano', id: 'p', status: 'da_completare', schedule: {} } as unknown as NextDue;
    expect(nextDueSummary(due, TODAY)).toBe("manca l'ultima volta");
  });
});
