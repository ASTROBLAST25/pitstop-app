/** Test: scheda Scadenze con «Prossima», «Poi» e la riga "senza data" (v1.1, SPEC.md P49). Solo calcoli. */
import { allDuesLabel, dueLayout, isNear, nextDueSummary, otherCarText, undatedText, type NextDue } from '../dues';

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
  test('quante, i primi due nomi e cosa succede (P102)', () => {
    const text = (...names: string[]) => undatedText({ names });
    expect(text()).toBeNull();
    expect(text('Bollo')).toEqual({ title: '1 voce senza data', caption: 'Bollo: finché manca la data non ti avviso' });
    expect(text('Tagliando', 'Bollo')).toEqual({ title: '2 voci senza data', caption: 'Tagliando e Bollo: finché manca la data non ti avviso' });
    expect(text('Tagliando', 'Bollo', 'Freni')?.caption).toBe("Tagliando, Bollo e un'altra: finché manca la data non ti avviso");
    expect(text('Tagliando', 'Bollo', 'Freni', 'Revisione')).toEqual({
      title: '4 voci senza data',
      caption: 'Tagliando, Bollo e altre 2: finché manca la data non ti avviso',
    });
  });
});

describe('Home (P102)', () => {
  test('«Altre auto»: prima le urgenti, poi le voci senza data', () => {
    expect(otherCarText({ urgent: 1, undated: 4 })).toBe('1 scadenza urgente');
    expect(otherCarText({ urgent: 3, undated: 0 })).toBe('3 scadenze urgenti');
    expect(otherCarText({ urgent: 0, undated: 7 })).toBe('7 voci senza data');
    expect(otherCarText({ urgent: 0, undated: 0 })).toBe('nessuna scadenza urgente');
  });

  test('il pulsante conta le urgenti che non stanno nelle 5 righe', () => {
    const next = ['scaduto', 'scaduto', 'probabile', 'in_arrivo', 'in_arrivo'].map((s, i) => item('scadenza', String(i), s as NextDue['status']));
    expect(allDuesLabel({ urgentCount: 9, next })).toBe('Tutte le scadenze (altre 4 urgenti)');
    expect(allDuesLabel({ urgentCount: 6, next })).toBe("Tutte le scadenze (un'altra urgente)");
    expect(allDuesLabel({ urgentCount: 5, next })).toBe('Tutte le scadenze');
    expect(allDuesLabel({ urgentCount: 0, next: [item('scadenza', 'a', 'ok')] })).toBe('Tutte le scadenze');
    expect(allDuesLabel({ urgentCount: 0, next: [] })).toBe('Tutte le scadenze');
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
