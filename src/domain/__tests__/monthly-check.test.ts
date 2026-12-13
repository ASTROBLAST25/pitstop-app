/**
 * Controllo del mese (v1.1, SPEC.md P58). Scelte dell'utente del 13/12/2026: pressione delle
 * gomme, olio, lavavetri e refrigerante; il primo sabato del mese; un avviso solo per tutte le
 * auto; non si spunta e non si ripete; spento finché non lo accendi.
 */
import {
  firstSaturday,
  joinNames,
  MONTHLY_CHECKS,
  planNotifications,
  type NotificationVehicle,
} from '../notifications';

// Domenica 13/12/2026, ore 10:30: il primo sabato utile è il 2 gennaio 2027.
const NOW = new Date(2026, 11, 13, 10, 30);

function vehicle(id: string, name: string, archived = false): NotificationVehicle {
  return { id, name, archived, readings: [], plans: [], deadlines: [] };
}

describe('primo sabato del mese', () => {
  test('mesi che iniziano in giorni diversi', () => {
    expect(firstSaturday(2026, 8)).toBe('2026-08-01'); // il 1° è sabato
    expect(firstSaturday(2026, 11)).toBe('2026-11-07'); // il 1° è domenica
    expect(firstSaturday(2027, 1)).toBe('2027-01-02'); // il 1° è venerdì
    expect(firstSaturday(2028, 2)).toBe('2028-02-05');
  });
});

describe('nomi delle auto', () => {
  test('una, due o più', () => {
    expect(joinNames(['Panda'])).toBe('Panda');
    expect(joinNames(['Panda', 'Rio'])).toBe('Panda e Rio');
    expect(joinNames(['Panda', 'Punto', 'Rio'])).toBe('Panda, Punto e Rio');
    expect(joinNames([])).toBe('');
  });
});

describe('controllo del mese nelle notifiche', () => {
  test('spento (come di partenza): nessun avviso', () => {
    expect(planNotifications([vehicle('v1', 'Panda')], NOW)).toEqual([]);
    expect(planNotifications([vehicle('v1', 'Panda')], NOW, null, false)).toEqual([]);
  });

  test('acceso: il primo sabato di ogni mese, uno solo per tutte le auto, alle 9:00', () => {
    const planned = planNotifications([vehicle('v1', 'Panda'), vehicle('v2', 'Rio')], NOW, null, true);
    expect(planned.slice(0, 4).map((n) => n.date)).toEqual(['2027-01-02', '2027-02-06', '2027-03-06', '2027-04-03']);
    expect(planned.every((n) => n.hour === 9 && n.kind === 'controlli')).toBe(true);
    expect(planned[0].title).toBe('Controllo del mese');
    expect(planned[0].body).toBe(`Panda e Rio: ${MONTHLY_CHECKS}`);
    // Circa 13 mesi avanti (fino a 400 giorni), uno al mese.
    expect(planned.length).toBe(13);
    expect(new Set(planned.map((n) => n.date.slice(0, 7))).size).toBe(planned.length);
  });

  test('le auto archiviate non ci sono; senza auto, nessun avviso', () => {
    const planned = planNotifications([vehicle('v1', 'Panda'), vehicle('v2', 'Vecchia', true)], NOW, null, true);
    expect(planned[0].body).toBe(`Panda: ${MONTHLY_CHECKS}`);
    expect(planNotifications([vehicle('v2', 'Vecchia', true)], NOW, null, true)).toEqual([]);
    expect(planNotifications([], NOW, null, true)).toEqual([]);
  });

  test('il sabato stesso: prima delle 9:00 vale ancora, dopo si passa al mese dopo', () => {
    const early = new Date(2027, 0, 2, 8, 0);
    const late = new Date(2027, 0, 2, 9, 30);
    expect(planNotifications([vehicle('v1', 'Panda')], early, null, true)[0].date).toBe('2027-01-02');
    expect(planNotifications([vehicle('v1', 'Panda')], late, null, true)[0].date).toBe('2027-02-06');
  });

  test('con altri avvisi lo stesso giorno: una notifica sola, il controllo dopo gli avvisi delle auto', () => {
    const panda: NotificationVehicle = {
      ...vehicle('v1', 'Panda'),
      deadlines: [
        { id: 'd1', type: 'bollo', title: 'Bollo', dueDate: '2027-01-02', isEstimated: false, recurrenceMonths: 12 },
      ],
    };
    const day = planNotifications([panda], NOW, null, true).find((n) => n.date === '2027-01-02');
    expect(day?.lines).toEqual(['Panda · Bollo scade oggi (02/01/2027)', `Controllo del mese (Panda): ${MONTHLY_CHECKS}`]);
    expect(day?.kind).toBe('scadenze'); // toccandola si aprono le Scadenze, come prima
    expect(day?.title).toBe('PitStop · 2 avvisi');
  });

  test('con il solo promemoria del backup lo stesso giorno, prima il controllo (apre la Home)', () => {
    const backup = { lastBackupAt: '2026-12-03T10:00:00.000Z', firstLaunchDoneAt: null };
    // Backup: 02/01/2027 (30 giorni dopo), poi ogni 7.
    const day = planNotifications([vehicle('v1', 'Panda')], NOW, backup, true).find((n) => n.date === '2027-01-02');
    expect(day?.lines).toEqual([`Controllo del mese (Panda): ${MONTHLY_CHECKS}`, 'Fai un backup dei tuoi dati']);
    expect(day?.kind).toBe('controlli');
  });
});
