/** "Aggiungi al calendario" (v1.1, SPEC.md §9.6): evento già compilato per le scadenze. */
import { deadlineCalendarEvent } from '../calendar';

const TODAY = '2026-12-08';

const deadline = (over: Partial<Parameters<typeof deadlineCalendarEvent>[0]> = {}) => ({
  type: 'assicurazione' as const,
  title: null,
  dueDate: '2027-03-15',
  isEstimated: false,
  recurrenceMonths: 12,
  ...over,
});

describe('evento di una scadenza', () => {
  test('titolo con il veicolo, tutto il giorno alla data di scadenza', () => {
    const event = deadlineCalendarEvent(deadline(), 'Panda', TODAY);
    expect(event).not.toBeNull();
    expect(event?.title).toBe('Assicurazione · Panda');
    expect(event?.allDay).toBe(true);
    // A metà giornata: Samsung e Google lo mostrano come evento di quel giorno solo.
    expect(event?.startDate.toISOString()).toBe('2027-03-15T12:00:00.000Z');
    expect(event?.endDate.toISOString()).toBe('2027-03-15T13:00:00.000Z');
    expect(event?.notes).toBe(
      'Scade il 15/03/2027.\nSi ripete ogni anno.\n' +
        'Promemoria creato da PitStop: se la data cambia, aggiorna anche questo evento.',
    );
  });

  test('"altro" usa il titolo scritto; data stimata e senza ripetizione', () => {
    const event = deadlineCalendarEvent(
      deadline({ type: 'altro', title: 'ZTL', isEstimated: true, recurrenceMonths: null }),
      'Panda',
      TODAY,
    );
    expect(event?.title).toBe('ZTL · Panda');
    expect(event?.notes.split('\n')).toEqual([
      'Scade il 15/03/2027.',
      'Data stimata, da confermare.',
      'Promemoria creato da PitStop: se la data cambia, aggiorna anche questo evento.',
    ]);
  });

  test('gomme: "da montare entro"', () => {
    const event = deadlineCalendarEvent(
      deadline({ type: 'gomme_estive', dueDate: '2027-05-15', recurrenceMonths: 12 }),
      'Panda',
      TODAY,
    );
    expect(event?.title).toBe('Gomme estive da montare · Panda');
    expect(event?.notes.startsWith('Da montare entro il 15/05/2027.')).toBe(true);
  });

  test("l'ultimo giorno del mese resta quel giorno", () => {
    const event = deadlineCalendarEvent(deadline({ dueDate: '2027-02-28' }), 'Panda', TODAY);
    expect(event?.startDate.toISOString()).toBe('2027-02-28T12:00:00.000Z');
    expect(event?.endDate.toISOString()).toBe('2027-02-28T13:00:00.000Z');
  });

  test('oggi sì; senza data o già passata no', () => {
    expect(deadlineCalendarEvent(deadline({ dueDate: TODAY }), 'Panda', TODAY)).not.toBeNull();
    expect(deadlineCalendarEvent(deadline({ dueDate: null }), 'Panda', TODAY)).toBeNull();
    expect(deadlineCalendarEvent(deadline({ dueDate: '2026-12-07' }), 'Panda', TODAY)).toBeNull();
  });
});
