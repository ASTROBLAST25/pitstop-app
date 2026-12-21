/** Cambio gomme (v1.1, SPEC.md §7.4): date proposte, modulo, testi, costi e notifiche. */
import { adminCostCategory } from '../costs';
import { doneVerb, validateTyreDraft } from '../deadline';
import { planNotifications, type NotificationVehicle, type PlannedNotification } from '../notifications';
import {
  ADMIN_DEFAULT_RECURRENCE,
  computeAdminSchedule,
  describeAdmin,
  describeTyreDate,
  isTyreType,
  nextTyreDue,
  proposeNextDue,
  TYRE_TYPES,
} from '../schedule';

describe('date proposte', () => {
  test('a dicembre: estive il 15 maggio e invernali il 15 novembre dell\'anno dopo', () => {
    expect(nextTyreDue('gomme_estive', '2026-12-08')).toBe('2027-05-15');
    expect(nextTyreDue('gomme_invernali', '2026-12-08')).toBe('2027-11-15');
  });

  test('a ottobre: le invernali sono di quest\'anno', () => {
    expect(nextTyreDue('gomme_invernali', '2026-10-20')).toBe('2026-11-15');
    expect(nextTyreDue('gomme_estive', '2026-10-20')).toBe('2027-05-15');
  });

  test('il giorno stesso conta ancora', () => {
    expect(nextTyreDue('gomme_invernali', '2026-11-15')).toBe('2026-11-15');
    expect(nextTyreDue('gomme_invernali', '2026-11-16')).toBe('2027-11-15');
  });

  test('si ripetono ogni anno, dalla data di prima e non da quando si montano', () => {
    expect(ADMIN_DEFAULT_RECURRENCE.gomme_invernali).toBe(12);
    expect(ADMIN_DEFAULT_RECURRENCE.gomme_estive).toBe(12);
    expect(proposeNextDue('gomme_invernali', '2026-11-15', '2026-10-20', 12)).toBe('2027-11-15');
    // Data cambiata dall'utente (es. 15 ottobre in montagna): resta quella.
    expect(proposeNextDue('gomme_invernali', '2026-10-15', '2026-11-02', 12)).toBe('2027-10-15');
  });

  test('i tipi delle gomme', () => {
    expect(TYRE_TYPES).toEqual(['gomme_invernali', 'gomme_estive']);
    expect(isTyreType('gomme_estive')).toBe(true);
    expect(isTyreType('bollo')).toBe(false);
  });
});

describe('modulo "Cambio gomme"', () => {
  test('crea i due promemoria con le date scelte', () => {
    const result = validateTyreDraft(
      { dates: { gomme_invernali: '2027-11-15', gomme_estive: '2027-05-15' }, notes: '  Gommista Rossi ' },
      TYRE_TYPES,
    );
    expect(result).toEqual({
      ok: true,
      value: [
        { type: 'gomme_invernali', title: null, dueDate: '2027-11-15', recurrenceMonths: 12, isEstimated: false, notes: 'Gommista Rossi' },
        { type: 'gomme_estive', title: null, dueDate: '2027-05-15', recurrenceMonths: 12, isEstimated: false, notes: 'Gommista Rossi' },
      ],
    });
  });

  test('se uno c\'è già, crea solo quello che manca', () => {
    const result = validateTyreDraft({ dates: { gomme_estive: '2027-05-15' }, notes: '' }, ['gomme_estive']);
    expect(result.ok && result.value.map((d) => d.type)).toEqual(['gomme_estive']);
  });

  test('le date servono', () => {
    const result = validateTyreDraft({ dates: { gomme_invernali: null, gomme_estive: '2027-02-30' }, notes: '' }, TYRE_TYPES);
    expect(result).toEqual({ ok: false, errors: { gomme_invernali: 'Inserisci la data.', gomme_estive: 'Data non valida.' } });
  });

  test('senza promemoria da creare non salva niente', () => {
    expect(validateTyreDraft({ dates: {}, notes: '' }, []).ok).toBe(false);
  });
});

describe('testi', () => {
  test('le gomme si montano', () => {
    expect(doneVerb('gomme_invernali')).toEqual({ action: 'Segna come montate', past: 'Montate' });
    expect(doneVerb('assicurazione')).toEqual({ action: 'Segna come pagata', past: 'Pagata' });
    // Bollo e serbatoio GPL al maschile (v1.6).
    expect(doneVerb('bollo')).toEqual({ action: 'Segna come pagato', past: 'Pagato' });
    expect(doneVerb('serbatoio_gpl')).toEqual({ action: 'Segna come fatto', past: 'Fatto' });
    expect(doneVerb('revisione')).toEqual({ action: 'Segna come fatta', past: 'Fatta' });
    expect(doneVerb('altro')).toEqual({ action: 'Segna come fatta', past: 'Fatta' });
  });

  test('"da montare entro", non "scade"', () => {
    expect(describeTyreDate('2026-11-15', '2026-11-15')).toBe('da montare entro oggi');
    expect(describeTyreDate('2026-11-15', '2026-11-03')).toBe('da montare entro 12 giorni');
    expect(describeTyreDate('2026-11-15', '2026-11-18')).toBe('da montare, in ritardo di 3 giorni');
    expect(describeTyreDate('2027-05-15', '2026-12-08')).toBe('da montare entro il 15/05/2027');
    const schedule = computeAdminSchedule('2026-11-15', '2026-11-03', 12);
    expect(schedule.status).toBe('in_arrivo');
    expect(describeAdmin(schedule, '2026-11-15', '2026-11-03', false, 'gomme_invernali')).toBe('da montare entro 12 giorni');
    // Gli altri tipi restano come prima.
    expect(describeAdmin(schedule, '2026-11-15', '2026-11-03', false, 'bollo')).toBe('tra 12 giorni');
  });

  test('l\'avviso arriva 30 giorni prima (da metà ottobre e da metà aprile)', () => {
    expect(computeAdminSchedule('2026-11-15', '2026-10-15', 12).status).toBe('ok');
    expect(computeAdminSchedule('2026-11-15', '2026-10-16', 12).status).toBe('in_arrivo');
    expect(computeAdminSchedule('2027-05-15', '2027-04-15', 12).status).toBe('in_arrivo');
  });
});

test('la spesa del gommista va nei costi delle gomme', () => {
  expect(adminCostCategory('gomme_invernali')).toBe('gomme');
  expect(adminCostCategory('gomme_estive')).toBe('gomme');
  expect(adminCostCategory('serbatoio_gpl')).toBe('impianto_gpl');
});

describe('notifiche', () => {
  const NOW = new Date(2026, 11, 7, 10, 30);
  const vehicle: NotificationVehicle = {
    id: 'v1',
    name: 'Punto',
    archived: false,
    readings: [],
    plans: [],
    deadlines: [
      { id: 'g1', type: 'gomme_estive', title: 'Gomme estive', dueDate: '2027-05-15', isEstimated: false, recurrenceMonths: 12 },
    ],
  };
  const lines = (list: PlannedNotification[], date: string) => list.find((n) => n.date === date)?.lines ?? [];

  test('avvisi a 30 e 7 giorni, il giorno stesso, poi in ritardo', () => {
    const list = planNotifications([vehicle], NOW);
    const dates = list.filter((n) => n.lines.some((l) => l.includes('Gomme estive'))).map((n) => n.date);
    expect(dates.slice(0, 4)).toEqual(['2027-04-15', '2027-05-08', '2027-05-15', '2027-05-22']);
    expect(lines(list, '2027-04-15')).toContain('Punto · Gomme estive: da montare entro il 15/05/2027');
    expect(lines(list, '2027-05-15')).toContain('Punto · Gomme estive: da montare entro oggi (15/05/2027)');
    expect(lines(list, '2027-05-22')).toContain('Punto · Gomme estive: da montare, in ritardo di 7 giorni');
  });
});
