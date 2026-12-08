/** Link delle righe del widget (v1.1, SPEC.md §9.7): andata e ritorno, e parametri sbagliati. */
import { parseWidgetTarget, widgetTargetPath } from '../link';

describe('widget: link delle righe', () => {
  test('dal percorso si torna allo stesso dettaglio', () => {
    expect(widgetTargetPath({ kind: 'piano', id: 'a1-b2' })).toBe('scadenze?apri=piano-a1-b2');
    expect(parseWidgetTarget('piano-a1-b2')).toEqual({ kind: 'piano', id: 'a1-b2' });
    expect(parseWidgetTarget('scadenza-xyz')).toEqual({ kind: 'scadenza', id: 'xyz' });
  });

  test('parametri mancanti o sbagliati non aprono niente', () => {
    expect(parseWidgetTarget(undefined)).toBeNull();
    expect(parseWidgetTarget(['piano-1'])).toBeNull();
    expect(parseWidgetTarget('intervento-1')).toBeNull();
    expect(parseWidgetTarget('piano-')).toBeNull();
    expect(parseWidgetTarget('piano')).toBeNull();
  });
});
