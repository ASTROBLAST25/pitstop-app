/** Test: scheda Scadenze divisa per urgenza e riga "senza data" (v1.1, SPEC.md P43). Solo calcoli. */
import { dueSections, nextDueSummary, undatedText, type NextDue } from '../dues';

const TODAY = '2026-12-09';

function item(kind: NextDue['kind'], id: string, status: NextDue['status']): NextDue {
  return { kind, id, status, date: null, kmLeft: null } as unknown as NextDue;
}

describe('dueSections', () => {
  test('divide per stato, tiene l\'ordine e lascia fuori quelle senza data', () => {
    const s = dueSections([
      item('piano', 'a', 'scaduto'),
      item('scadenza', 'b', 'probabile'),
      item('tagliando', 't', 'in_arrivo'),
      item('piano', 'c', 'da_completare'),
      item('scadenza', 'd', 'ok'),
      item('piano', 'e', 'ok'),
    ]);
    expect(s.now.map((d) => d.id)).toEqual(['a', 'b']);
    expect(s.soon.map((d) => d.id)).toEqual(['t']);
    expect(s.ok.map((d) => d.id)).toEqual(['d', 'e']);
    expect(s.undatedTagliando).toBeNull();
  });

  test('il tagliando senza data si tiene a parte', () => {
    const s = dueSections([item('tagliando', 't', 'da_completare')]);
    expect(s.undatedTagliando?.id).toBe('t');
    expect([...s.now, ...s.soon, ...s.ok]).toEqual([]);
  });
});

describe('undatedText', () => {
  test('manutenzioni, scadenze, nessuna', () => {
    expect(undatedText({ plans: 0, deadlines: 0 })).toBeNull();
    expect(undatedText({ plans: 1, deadlines: 0 })).toBe('1 manutenzione senza data');
    expect(undatedText({ plans: 12, deadlines: 0 })).toBe('12 manutenzioni senza data');
    expect(undatedText({ plans: 0, deadlines: 1 })).toBe('1 scadenza senza data');
    expect(undatedText({ plans: 3, deadlines: 1 })).toBe('4 scadenze senza data');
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
