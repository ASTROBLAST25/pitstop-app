/**
 * Prove del calcolo delle notifiche (SPEC.md §7.5, CA-10..CA-16).
 * "Adesso" è il 07/12/2026: alle 10:30 se non indicato diversamente.
 */
import {
  BACKUP_REMINDER_TEXT,
  HORIZON_DAYS,
  MAX_NOTIFICATIONS,
  planNotifications,
  type NotificationVehicle,
  type PlannedNotification,
} from '../notifications';
import type { Reading } from '../odometer';
import { ADMIN_DEFAULT_RECURRENCE } from '../schedule';

const NOW = new Date(2026, 11, 7, 10, 30);
const EARLY = new Date(2026, 11, 7, 8, 0);

function readings(...items: [string, number][]): Reading[] {
  return items.map(([date, km], i) => ({ id: `r${i}`, date, km }));
}

/** Scadenza di prova: senza ricorrenza indicata usa quella predefinita del tipo (assicurazione 12 mesi…). */
type DeadlineFixture = Omit<NotificationVehicle['deadlines'][number], 'recurrenceMonths'> & {
  recurrenceMonths?: number | null;
};

function vehicle(
  partial: Omit<Partial<NotificationVehicle>, 'deadlines'> & { deadlines?: DeadlineFixture[] },
): NotificationVehicle {
  const { deadlines = [], ...rest } = partial;
  return {
    id: 'v1',
    name: 'Punto',
    archived: false,
    readings: [],
    plans: [],
    ...rest,
    deadlines: deadlines.map((d) => ({ ...d, recurrenceMonths: d.recurrenceMonths ?? ADMIN_DEFAULT_RECURRENCE[d.type] })),
  };
}

/** Esempio A: "Olio motore e filtro olio", 30.000 km o 24 mesi, base 15/03/2025 a 182.000 km. */
const PLAN_A = {
  id: 'pA',
  name: 'Olio motore e filtro olio',
  active: true,
  rule: { intervalKm: 30000, intervalMonths: 24 },
  base: { date: '2025-03-15', km: 182000, source: 'manuale' as const },
};
const READINGS_A = readings(['2025-12-01', 186000], ['2026-12-01', 193000]);

/** Esempio B: "Tagliando", 15.000 km o 12 mesi, base 10/06/2026 a 186.600 km; 60 km/giorno. */
const PLAN_B = {
  id: 'pB',
  name: 'Tagliando',
  active: true,
  rule: { intervalKm: 15000, intervalMonths: 12 },
  base: { date: '2026-06-10', km: 186600, source: 'manuale' as const },
};
const READINGS_B = readings(['2025-12-01', 175100], ['2026-12-01', 197000]);

const REVISION_C = { id: 'dC', type: 'revisione' as const, title: 'Revisione', dueDate: '2027-03-31', isEstimated: false };
const INSURANCE_D = { id: 'dD', type: 'assicurazione' as const, title: 'Assicurazione', dueDate: '2027-07-05', isEstimated: false };

/** Date (AAAA-MM-GG) delle notifiche con almeno una riga che contiene `text`. */
function datesWith(list: PlannedNotification[], text: string): string[] {
  return list.filter((n) => n.lines.some((l) => l.includes(text))).map((n) => n.date);
}

function lineOn(list: PlannedNotification[], date: string, text: string): string | undefined {
  return list.find((n) => n.date === date)?.lines.find((l) => l.includes(text));
}

describe('CA-10: notifiche esempio A (prima la scadenza a tempo)', () => {
  const list = planNotifications([vehicle({ readings: READINGS_A, plans: [PLAN_A] })], NOW);

  it('30 e 7 giorni prima, il giorno stesso, poi ogni 7 giorni (8 promemoria)', () => {
    expect(datesWith(list, 'Olio motore')).toEqual([
      '2027-02-13',
      '2027-03-08',
      '2027-03-15',
      '2027-03-22',
      '2027-03-29',
      '2027-04-05',
      '2027-04-12',
      '2027-04-19',
      '2027-04-26',
      '2027-05-03',
      '2027-05-10',
    ]);
  });

  it('nessun avviso a km, perché D_kpre e D_k cadono dopo D_eff', () => {
    expect(list.flatMap((n) => n.lines).some((l) => l.includes('Olio') && l.includes('km'))).toBe(false);
  });

  it('testi e ora', () => {
    expect(lineOn(list, '2027-02-13', 'Olio')).toBe('Punto · Olio motore e filtro olio tra 30 giorni (15/03/2027)');
    expect(lineOn(list, '2027-03-08', 'Olio')).toBe('Punto · Olio motore e filtro olio tra 7 giorni (15/03/2027)');
    expect(lineOn(list, '2027-03-15', 'Olio')).toBe('Punto · Olio motore e filtro olio scade oggi (15/03/2027)');
    expect(lineOn(list, '2027-03-29', 'Olio')).toBe('Punto · Olio motore e filtro olio scaduto da 14 giorni');
    expect(list.every((n) => n.hour === 9)).toBe(true);
  });
});

describe('CA-11: notifiche esempio B (prima la scadenza a km)', () => {
  const list = planNotifications([vehicle({ readings: READINGS_B, plans: [PLAN_B] })], NOW);

  it('D_kpre, D_k, poi settimanali; nessun preavviso legato a D_t', () => {
    expect(datesWith(list, 'Tagliando')).toEqual([
      '2027-01-14',
      '2027-02-16',
      '2027-02-23',
      '2027-03-02',
      '2027-03-09',
      '2027-03-16',
      '2027-03-23',
      '2027-03-30',
      '2027-04-06',
      '2027-04-13',
    ]);
  });

  it('testi dei piani a km', () => {
    expect(lineOn(list, '2027-01-14', 'Tagliando')).toBe('Punto · Tagliando: mancano circa 2.000 km');
    expect(lineOn(list, '2027-02-16', 'Tagliando')).toBe(
      'Punto · Tagliando: forse hai raggiunto i km previsti: aggiornali',
    );
    expect(lineOn(list, '2027-02-23', 'Tagliando')).toBe('Punto · Tagliando: forse hai raggiunto i km da 7 giorni: aggiornali');
  });

  it('se una lettura reale raggiunge i km, i promemoria contano da quel giorno e dicono "scaduto"', () => {
    const withReading = readings(['2025-12-01', 175100], ['2026-11-20', 196000], ['2026-12-05', 201700]);
    const l = planNotifications([vehicle({ readings: withReading, plans: [PLAN_B] })], NOW);
    expect(datesWith(l, 'Tagliando').slice(0, 2)).toEqual(['2026-12-12', '2026-12-19']);
    expect(lineOn(l, '2026-12-12', 'Tagliando')).toBe('Punto · Tagliando scaduto da 7 giorni');
  });
});

describe('CA-12: notifiche esempi C e D', () => {
  const list = planNotifications([vehicle({ deadlines: [REVISION_C, INSURANCE_D] })], NOW);

  it('C: revisione al 31/03/2027', () => {
    expect(datesWith(list, 'Revisione').slice(0, 4)).toEqual(['2027-03-01', '2027-03-24', '2027-03-31', '2027-04-07']);
    expect(lineOn(list, '2027-03-24', 'Revisione')).toBe('Punto · Revisione tra 7 giorni (31/03/2027)');
    expect(lineOn(list, '2027-04-07', 'Revisione')).toBe('Punto · Revisione scaduta da 7 giorni');
  });

  it('D: assicurazione al 05/07/2027, poi ogni 7 giorni', () => {
    expect(datesWith(list, 'Assicurazione').slice(0, 5)).toEqual([
      '2027-06-05',
      '2027-06-28',
      '2027-07-05',
      '2027-07-12',
      '2027-07-19',
    ]);
    expect(datesWith(list, 'Assicurazione')).toHaveLength(3 + 8);
  });

  it('assicurazione a rate mensili: avvisi solo 7 giorni prima e il giorno stesso', () => {
    const monthly = planNotifications([vehicle({ deadlines: [{ ...INSURANCE_D, recurrenceMonths: 1 }] })], NOW);
    expect(datesWith(monthly, 'Assicurazione').slice(0, 3)).toEqual(['2027-06-28', '2027-07-05', '2027-07-12']);
    expect(lineOn(monthly, '2027-06-28', 'Assicurazione')).toBe('Punto · Assicurazione tra 7 giorni (05/07/2027)');
    expect(datesWith(monthly, 'Assicurazione')).toHaveLength(2 + 8);
    // Ogni 2 mesi: come la rata mensile. Ogni 3 mesi: torna l'avviso a 30 giorni.
    const bimonthly = planNotifications([vehicle({ deadlines: [{ ...INSURANCE_D, recurrenceMonths: 2 }] })], NOW);
    expect(datesWith(bimonthly, 'Assicurazione')[0]).toBe('2027-06-28');
    const quarterly = planNotifications([vehicle({ deadlines: [{ ...INSURANCE_D, recurrenceMonths: 3 }] })], NOW);
    expect(datesWith(quarterly, 'Assicurazione')[0]).toBe('2027-06-05');
  });

  it('data stimata indicata nel testo; bollo al maschile; "altro" con frase neutra', () => {
    const l = planNotifications(
      [
        vehicle({
          deadlines: [
            { ...REVISION_C, isEstimated: true },
            { id: 'b', type: 'bollo', title: 'Bollo', dueDate: '2027-01-31', isEstimated: false },
            { id: 'x', type: 'altro', title: 'Estintore', dueDate: '2027-01-20', isEstimated: false },
          ],
        }),
      ],
      NOW,
    );
    expect(lineOn(l, '2027-03-01', 'Revisione')).toBe('Punto · Revisione tra 30 giorni (31/03/2027, data stimata)');
    expect(lineOn(l, '2027-02-07', 'Bollo')).toBe('Punto · Bollo scaduto da 7 giorni');
    expect(lineOn(l, '2027-01-27', 'Estintore')).toBe('Punto · Estintore: scadenza superata da 7 giorni');
  });
});

describe('promemoria km non aggiornati', () => {
  it('ultima lettura 01/12/2026 → 31/12/2026, 30/01/2027, 01/03/2027', () => {
    const list = planNotifications([vehicle({ readings: READINGS_A, plans: [PLAN_A] })], NOW);
    expect(datesWith(list, 'Aggiorna i km')).toEqual(['2026-12-31', '2027-01-30', '2027-03-01']);
    expect(lineOn(list, '2026-12-31', 'Aggiorna')).toBe('Punto · Aggiorna i km: ultimo dato del 01/12/2026');
  });

  it('niente promemoria km senza piani a km attivi e completi', () => {
    const timeOnly = { ...PLAN_A, id: 't', rule: { intervalKm: null, intervalMonths: 12 } };
    const inactive = { ...PLAN_B, active: false };
    const incomplete = { ...PLAN_B, id: 'i', base: null };
    for (const plans of [[timeOnly], [inactive], [incomplete], []]) {
      const list = planNotifications([vehicle({ readings: READINGS_A, plans })], NOW);
      expect(datesWith(list, 'Aggiorna i km')).toEqual([]);
    }
  });
});

describe('CA-13: raggruppamento', () => {
  it('il 01/03/2027 revisione −30 giorni + promemoria km → una notifica con 2 righe', () => {
    const list = planNotifications([vehicle({ readings: READINGS_A, plans: [PLAN_A], deadlines: [REVISION_C] })], NOW);
    const day = list.filter((n) => n.date === '2027-03-01');
    expect(day).toHaveLength(1);
    expect(day[0].title).toBe('PitStop · 2 avvisi');
    expect(day[0].lines).toEqual([
      'Punto · Revisione tra 30 giorni (31/03/2027)',
      'Punto · Aggiorna i km: ultimo dato del 01/12/2026',
    ]);
    expect(day[0].body).toBe(day[0].lines.join('\n'));
    expect(day[0].id).toBe('ag-2027-03-01');
  });

  it('con un solo avviso il titolo è l\'avviso stesso', () => {
    const list = planNotifications([vehicle({ deadlines: [INSURANCE_D] })], NOW);
    expect(list[0].title).toBe('Punto · Assicurazione tra 30 giorni (05/07/2027)');
    expect(list[0].lines).toHaveLength(1);
  });

  it('più veicoli nello stesso giorno: una sola notifica, in ordine di veicolo; si apre il primo', () => {
    const list = planNotifications(
      [
        vehicle({ id: 'v1', name: 'Punto', deadlines: [INSURANCE_D] }),
        vehicle({ id: 'v2', name: 'Panda', deadlines: [{ ...INSURANCE_D, id: 'd2', type: 'bollo', title: 'Bollo' }] }),
      ],
      NOW,
    );
    const day = list.find((n) => n.date === '2027-06-05');
    expect(day?.lines).toEqual([
      'Punto · Assicurazione tra 30 giorni (05/07/2027)',
      'Panda · Bollo tra 30 giorni (05/07/2027)',
    ]);
    expect(day?.vehicleId).toBe('v1');
    expect(new Set(list.map((n) => n.date)).size).toBe(list.length);
  });
});

describe('CA-14: niente notifiche nel passato', () => {
  const dueToday = { id: 'oggi', type: 'assicurazione' as const, title: 'Assicurazione', dueDate: '2026-12-07', isEstimated: false };

  it('alle 10:30 un evento di oggi non viene programmato', () => {
    const list = planNotifications([vehicle({ deadlines: [dueToday] })], NOW);
    expect(list.some((n) => n.date === '2026-12-07')).toBe(false);
    expect(list[0].date).toBe('2026-12-14');
  });

  it('alle 08:00 viene programmato per le 9:00', () => {
    const list = planNotifications([vehicle({ deadlines: [dueToday] })], EARLY);
    expect(list[0]).toMatchObject({ id: 'ag-2026-12-07', date: '2026-12-07', hour: 9 });
    expect(list[0].title).toBe('Punto · Assicurazione scade oggi (07/12/2026)');
  });

  it('una scadenza già superata: i prossimi 8 promemoria futuri', () => {
    const past = { ...dueToday, dueDate: '2026-11-20' };
    const list = planNotifications([vehicle({ deadlines: [past] })], NOW);
    expect(list.map((n) => n.date)).toEqual([
      '2026-12-11',
      '2026-12-18',
      '2026-12-25',
      '2027-01-01',
      '2027-01-08',
      '2027-01-15',
      '2027-01-22',
      '2027-01-29',
    ]);
    expect(list[0].title).toBe('Punto · Assicurazione scaduta da 21 giorni');
  });
});

describe('CA-15: da completare, disattivati, archiviati', () => {
  it('piano da completare: nessuna notifica', () => {
    const list = planNotifications([vehicle({ readings: READINGS_B, plans: [{ ...PLAN_B, base: null }] })], NOW);
    expect(list).toEqual([]);
  });

  it('piano a km senza i km della base: nessuna notifica', () => {
    const noKm = { ...PLAN_B, base: { ...PLAN_B.base, km: null } };
    expect(planNotifications([vehicle({ readings: READINGS_B, plans: [noKm] })], NOW)).toEqual([]);
  });

  it('scadenza senza data (serbatoio GPL da completare): nessuna notifica', () => {
    const gpl = { id: 'g', type: 'serbatoio_gpl' as const, title: 'Serbatoio GPL', dueDate: null, isEstimated: false };
    expect(planNotifications([vehicle({ deadlines: [gpl] })], NOW)).toEqual([]);
  });

  it('piano disattivato e veicolo archiviato: nessuna notifica', () => {
    expect(planNotifications([vehicle({ readings: READINGS_A, plans: [{ ...PLAN_A, active: false }] })], NOW)).toEqual([]);
    expect(
      planNotifications([vehicle({ archived: true, readings: READINGS_A, plans: [PLAN_A], deadlines: [REVISION_C] })], NOW),
    ).toEqual([]);
  });

  it('piano solo a km senza media: niente avvisi del piano, resta il promemoria km', () => {
    const kmOnly = { ...PLAN_B, rule: { intervalKm: 15000, intervalMonths: null } };
    const list = planNotifications([vehicle({ readings: readings(['2026-12-01', 197000]), plans: [kmOnly] })], NOW);
    expect(datesWith(list, 'Tagliando')).toEqual([]);
    expect(datesWith(list, 'Aggiorna i km')).toEqual(['2026-12-31', '2027-01-30', '2027-03-01']);
  });
});

describe('CA-16 e limiti', () => {
  const data = [
    vehicle({ id: 'v1', readings: READINGS_A, plans: [PLAN_A], deadlines: [REVISION_C, INSURANCE_D] }),
    vehicle({ id: 'v2', name: 'Panda', readings: READINGS_B, plans: [PLAN_B] }),
  ];

  it('stessi dati e stesso istante → stesso identico elenco', () => {
    expect(planNotifications(data, NOW)).toEqual(planNotifications(data, new Date(NOW.getTime())));
  });

  it('elenco ordinato per data, un id per giorno', () => {
    const list = planNotifications(data, NOW);
    const dates = list.map((n) => n.date);
    expect([...dates].sort()).toEqual(dates);
    expect(list.map((n) => n.id)).toEqual(dates.map((d) => `ag-${d}`));
  });

  it(`entro ${HORIZON_DAYS} giorni`, () => {
    // 07/12/2026 + 400 giorni = 11/01/2028
    const far = { id: 'f', type: 'altro' as const, title: 'Lontana', dueDate: '2028-01-20', isEstimated: false };
    const list = planNotifications([vehicle({ deadlines: [far] })], NOW);
    expect(list.map((n) => n.date)).toEqual(['2027-12-21']);
  });

  it(`al massimo ${MAX_NOTIFICATIONS} notifiche, le più vicine`, () => {
    const many = Array.from({ length: 40 }, (_, i) => ({
      id: `d${i}`,
      type: 'altro' as const,
      title: `Scadenza ${i}`,
      dueDate: `2027-0${1 + Math.floor(i / 10)}-${String(10 + (i % 10)).padStart(2, '0')}`,
      isEstimated: false,
    }));
    const list = planNotifications([vehicle({ deadlines: many })], NOW);
    expect(list).toHaveLength(MAX_NOTIFICATIONS);
    // La prima: 30 giorni prima del 10/01/2027. L'ultimo promemoria dell'ultima scadenza (19/04/2027 + 56 giorni) resta fuori.
    expect(list[0].date).toBe('2026-12-11');
    expect(list[list.length - 1].date < '2027-06-14').toBe(true);
  });
});

describe('promemoria di backup', () => {
  const at = (iso: string) => iso;
  const dates = (list: PlannedNotification[]) => list.map((n) => n.date);

  test('30 giorni dopo l’ultimo backup, poi ogni 7 giorni (i prossimi 4)', () => {
    const list = planNotifications([], NOW, { lastBackupAt: at('2026-12-01T18:30:00Z'), firstLaunchDoneAt: at('2026-11-01T10:00:00Z') });
    expect(dates(list)).toEqual(['2026-12-31', '2027-01-07', '2027-01-14', '2027-01-21']);
    expect(list[0].title).toBe(BACKUP_REMINDER_TEXT);
    expect(list[0].body).toBe('Tocca per salvare i tuoi dati.');
    expect(list[0].kind).toBe('backup');
  });

  test('senza backup si conta dalla fine del primo avvio; se è già passato, i prossimi promemoria settimanali', () => {
    // Primo avvio il 01/10/2026: 31/10, 07/11, … oggi è il 07/12 alle 10:30 → dal 12/12.
    const list = planNotifications([], NOW, { lastBackupAt: null, firstLaunchDoneAt: at('2026-10-01T10:00:00Z') });
    expect(dates(list)).toEqual(['2026-12-12', '2026-12-19', '2026-12-26', '2027-01-02']);
  });

  test('il promemoria di oggi solo prima delle 9:00', () => {
    const input = { lastBackupAt: at('2026-11-07T10:00:00Z'), firstLaunchDoneAt: null };
    expect(dates(planNotifications([], EARLY, input))[0]).toBe('2026-12-07');
    expect(dates(planNotifications([], NOW, input))[0]).toBe('2026-12-14');
  });

  test('stesso giorno di un avviso di un veicolo: una sola notifica, il veicolo per primo', () => {
    const v = vehicle({
      deadlines: [{ id: 'd1', type: 'bollo', title: 'Bollo', dueDate: '2027-01-30', isEstimated: false }],
    });
    // Bollo: avviso 30 giorni prima = 31/12/2026, stesso giorno del promemoria di backup.
    const list = planNotifications([v], NOW, { lastBackupAt: at('2026-12-01T18:30:00Z'), firstLaunchDoneAt: null });
    const day = list.find((n) => n.date === '2026-12-31')!;
    expect(day.lines).toEqual(['Punto · Bollo tra 30 giorni (30/01/2027)', BACKUP_REMINDER_TEXT]);
    expect(day.kind).toBe('scadenze');
    expect(day.vehicleId).toBe('v1');
  });

  test('senza date (primo avvio non finito): nessun promemoria', () => {
    expect(planNotifications([], NOW, { lastBackupAt: null, firstLaunchDoneAt: null })).toEqual([]);
  });
});

describe('tagliando: un avviso solo (v1.1, scelta dell\'utente del 09/12/2026)', () => {
  const plan = (id: string, name: string, months: number, baseDate: string | null, tagliandoRole?: 'tagliando' | 'membro') => ({
    id,
    name,
    active: true,
    rule: { intervalKm: null, intervalMonths: months },
    base: baseDate ? { date: baseDate, km: null, source: 'manuale' as const } : null,
    tagliandoRole,
  });
  // Tagliando al 01/03/2027; olio insieme a lui; filtro aria prima (01/02/2027); liquido freni dopo (01/01/2028).
  const tagliando = plan('t', 'Tagliando: controlli generali', 12, '2026-03-01', 'tagliando');
  const olio = plan('o', 'Olio motore e filtro olio', 12, '2026-03-01', 'membro');
  const aria = plan('a', 'Filtro aria', 24, '2025-02-01', 'membro');
  const freni = plan('f', 'Liquido freni', 24, '2026-01-01', 'membro');

  it('il tagliando si chiama "Tagliando"; i piani che scadono con lui o dopo stanno zitti', () => {
    const list = planNotifications([vehicle({ plans: [tagliando, olio, aria, freni] })], NOW);
    const lines = list.flatMap((n) => n.lines);
    expect(lineOn(list, '2027-01-30', 'Tagliando')).toBe('Punto · Tagliando tra 30 giorni (01/03/2027)');
    expect(lines.some((l) => l.includes('Olio'))).toBe(false);
    expect(lines.some((l) => l.includes('Liquido freni'))).toBe(false);
  });

  it('un piano che scade prima del tagliando avvisa come "Tagliando: <piano>"', () => {
    const list = planNotifications([vehicle({ plans: [tagliando, olio, aria, freni] })], NOW);
    expect(lineOn(list, '2027-01-02', 'Filtro aria')).toBe('Punto · Tagliando: Filtro aria tra 30 giorni (01/02/2027)');
  });

  it('da scaduti: "scaduta" per un lavoro da solo, "scaduto" per il tagliando e le sue righe (P103)', () => {
    const cinghia = { ...plan('c', 'Cinghia', 24, '2025-02-01'), feminine: true };
    const alone = planNotifications([vehicle({ plans: [cinghia] })], NOW);
    expect(lineOn(alone, '2027-02-08', 'Cinghia')).toBe('Punto · Cinghia scaduta da 7 giorni');
    const list = planNotifications([vehicle({ plans: [tagliando, { ...aria, feminine: true }] })], NOW);
    expect(lineOn(list, '2027-02-08', 'Filtro aria')).toBe('Punto · Tagliando: Filtro aria scaduto da 7 giorni');
    expect(lineOn(list, '2027-03-08', 'Punto · Tagliando scaduto')).toBe('Punto · Tagliando scaduto da 7 giorni');
  });

  it('tagliando da completare o disattivato: ogni piano avvisa con il suo nome', () => {
    const incomplete = planNotifications([vehicle({ plans: [{ ...tagliando, base: null }, olio, freni] })], NOW);
    expect(lineOn(incomplete, '2027-01-30', 'Olio')).toBe('Punto · Olio motore e filtro olio tra 30 giorni (01/03/2027)');
    expect(datesWith(incomplete, 'Liquido freni').length).toBeGreaterThan(0);
    const inactive = planNotifications([vehicle({ plans: [{ ...tagliando, active: false }, olio] })], NOW);
    expect(lineOn(inactive, '2027-01-30', 'Olio')).toBe('Punto · Olio motore e filtro olio tra 30 giorni (01/03/2027)');
  });
});

describe('promemoria dei km (v1.4, P63)', () => {
  it('da solo apre «Aggiorna km» del veicolo', () => {
    const list = planNotifications([vehicle({ readings: READINGS_A, plans: [PLAN_A] })], NOW);
    const day = list.find((n) => n.date === '2026-12-31');
    expect(day?.kind).toBe('km');
    expect(day?.body).toBe('Tocca per aggiornarli.');
  });

  it('insieme ad altri avvisi apre le Scadenze', () => {
    const list = planNotifications([vehicle({ readings: READINGS_A, plans: [PLAN_A], deadlines: [REVISION_C] })], NOW);
    expect(list.find((n) => n.date === '2027-03-01')?.kind).toBe('scadenze');
  });

  it('spento: nessun promemoria dei km, gli altri avvisi restano', () => {
    const on = planNotifications([vehicle({ readings: READINGS_A, plans: [PLAN_A], deadlines: [REVISION_C] })], NOW);
    const off = planNotifications([vehicle({ readings: READINGS_A, plans: [PLAN_A], deadlines: [REVISION_C] })], NOW, null, false, false);
    expect(datesWith(off, 'Aggiorna i km')).toEqual([]);
    expect(off.flatMap((n) => n.lines)).toEqual(on.flatMap((n) => n.lines).filter((l) => !l.includes('Aggiorna i km')));
  });
});

describe('Il tuo anno (v1.6, P79)', () => {
  const recapOf = (list: PlannedNotification[]) => list.find((p) => p.date === '2026-12-31');

  it('il 31/12, solo per le auto non archiviate con dati in quell\'anno', () => {
    const data = [
      vehicle({ id: 'v1', name: 'Rio', activeYears: [2025, 2026] }),
      vehicle({ id: 'v2', name: 'Panda', activeYears: [2026] }),
      vehicle({ id: 'v3', name: 'Vecchia', activeYears: [2026], archived: true }),
      vehicle({ id: 'v4', name: 'Vuota', activeYears: [2024] }),
    ];
    const n = recapOf(planNotifications(data, NOW));
    expect(n).toMatchObject({ title: 'Il tuo 2026 con Rio e Panda è pronto', body: 'Tocca per vederlo.', kind: 'anno', vehicleId: '' });
  });

  it("con un'auto sola apre il suo riepilogo", () => {
    const n = recapOf(planNotifications([vehicle({ id: 'v1', name: 'Rio', activeYears: [2026] })], NOW));
    expect(n).toMatchObject({ kind: 'anno', vehicleId: 'v1' });
  });

  it('spenta nelle impostazioni o senza dati: niente', () => {
    const data = [vehicle({ id: 'v1', name: 'Rio', activeYears: [2026] })];
    expect(recapOf(planNotifications(data, NOW, null, false, true, false))).toBeUndefined();
    expect(recapOf(planNotifications([vehicle({ name: 'Rio' })], NOW))).toBeUndefined();
  });

  it('nello stesso giorno di altri avvisi viene dopo quelli dei veicoli', () => {
    const data = [
      vehicle({
        id: 'v1',
        name: 'Rio',
        activeYears: [2026],
        deadlines: [{ id: 'd1', type: 'bollo', title: 'Bollo', dueDate: '2026-12-31', isEstimated: false }],
      }),
    ];
    const n = recapOf(planNotifications(data, NOW));
    expect(n?.lines).toEqual(['Rio · Bollo scade oggi (31/12/2026)', 'Il tuo 2026 con Rio è pronto']);
    expect(n?.kind).toBe('scadenze');
  });
});

describe('Il tuo anno: nomi uguali', () => {
  it('due auto con lo stesso nome compaiono una volta sola', () => {
    const data = [
      vehicle({ id: 'v1', name: 'Punto', activeYears: [2026] }),
      vehicle({ id: 'v2', name: 'Punto', activeYears: [2026] }),
    ];
    const n = planNotifications(data, NOW).find((p) => p.date === '2026-12-31');
    expect(n?.title).toBe('Il tuo 2026 con Punto è pronto');
    expect(n?.vehicleId).toBe('');
  });
});
