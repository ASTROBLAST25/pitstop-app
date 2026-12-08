/** "Aggiungi al calendario" (v1.1, SPEC.md §9.6): evento già compilato per scadenze e piani. */
import { deadlineCalendarEvent, planCalendarEvent } from '../calendar';
import type { PlanSchedule } from '../schedule';

const TODAY = '2026-12-08';

const deadline = (over: Partial<Parameters<typeof deadlineCalendarEvent>[0]> = {}) => ({
  type: 'assicurazione' as const,
  title: null,
  dueDate: '2027-03-15',
  isEstimated: false,
  recurrenceMonths: 12,
  ...over,
});

const schedule = (over: Partial<PlanSchedule> = {}): PlanSchedule => ({
  status: 'ok',
  base: { date: '2026-03-15', km: 180000, source: 'manuale' },
  dueDate: '2027-03-15',
  dueKm: 200000,
  warnKm: 199000,
  estDueDate: '2027-08-18',
  estWarnDate: '2027-08-01',
  effectiveDate: '2027-03-15',
  dueToday: false,
  kmLeft: 15000,
  progress: 0.3,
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

describe('evento di un piano', () => {
  test('alla data più vicina, con la spiegazione del calcolo', () => {
    const event = planCalendarEvent({ name: 'Tagliando' }, schedule(), 'Panda', TODAY);
    expect(event?.title).toBe('Tagliando · Panda');
    expect(event?.startDate.toISOString()).toBe('2027-03-15T12:00:00.000Z');
    expect(event?.notes.split('\n')).toEqual([
      'Scade il 15/03/2027 o a 200.000 km; stima per i km: 18/08/2027.',
      'Promemoria creato da PitStop: se la data cambia, aggiorna anche questo evento.',
    ]);
  });

  test('se la stima per i km arriva prima, l\'evento è alla stima e lo dice', () => {
    const event = planCalendarEvent(
      { name: 'Tagliando' },
      schedule({ estDueDate: '2027-01-20', effectiveDate: '2027-01-20' }),
      'Panda',
      TODAY,
    );
    expect(event?.startDate.toISOString()).toBe('2027-01-20T12:00:00.000Z');
    expect(event?.notes).toContain('La data dell\'evento è la stima per i km');
  });

  test('piano solo a km: la data è la stima', () => {
    const event = planCalendarEvent(
      { name: 'Cinghia' },
      schedule({ dueDate: null, estDueDate: '2028-06-01', effectiveDate: '2028-06-01' }),
      'Panda',
      TODAY,
    );
    expect(event?.startDate.toISOString()).toBe('2028-06-01T12:00:00.000Z');
    expect(event?.notes).toContain('stima per i km');
  });

  test('niente evento se il piano è da completare, senza data o già scaduto', () => {
    const plan = { name: 'Tagliando' };
    expect(planCalendarEvent(plan, schedule({ status: 'da_completare' }), 'Panda', TODAY)).toBeNull();
    expect(
      planCalendarEvent(plan, schedule({ dueDate: null, estDueDate: null, effectiveDate: null }), 'Panda', TODAY),
    ).toBeNull();
    expect(
      planCalendarEvent(plan, schedule({ status: 'scaduto', effectiveDate: '2026-11-30' }), 'Panda', TODAY),
    ).toBeNull();
  });
});
