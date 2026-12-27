/** Widget "Prossime scadenze" (v1.1, SPEC.md §9.7, P37): cosa mostra e da dove lo legge. */
import { createCustomCategory, setBuiltInCategoryLook } from '@/db/categories';
import { prepareDatabase, type Db } from '@/db/database';
import { createDeadline } from '@/db/deadlines';
import { createPlan } from '@/db/plans';
import { setSetting, SETTING_KEYS } from '@/db/settings';
import { createVehicle, setVehicleArchived } from '@/db/vehicles';
import type { DeadlineInput } from '@/domain/deadline';
import type { VehicleInput } from '@/domain/vehicle';
import { createTestDb } from '@/test-utils/node-db';

import { widgetTargetPath } from '../link';
import { loadWidgetModel, MESSAGES, rowsThatFit, spanText, whenText } from '../model';

jest.mock('@/db/ids', () => {
  let counter = 0;
  return { newId: () => `id-${++counter}` };
});

const TODAY = '2026-12-08';

const car = (name: string): VehicleInput => ({
  name,
  make: 'Fiat',
  model: 'Punto',
  year: 2011,
  fuelType: 'benzina',
  timingDrive: null,
  hasAdblue: false,
  plate: 'XX000XX',
  registrationDate: null,
  notes: 'nota privata',
});

const deadline = (type: DeadlineInput['type'], dueDate: string | null): DeadlineInput => ({
  type,
  title: null,
  dueDate,
  recurrenceMonths: 12,
  isEstimated: false,
  notes: 'nota privata',
});

async function freshDb(): Promise<Db> {
  const db = createTestDb();
  await prepareDatabase(db);
  return db;
}

const addCar = (db: Db, name: string) => createVehicle(db, car(name), { initialKm: 100_000, today: TODAY, planKeys: null });

describe('widget: cosa mostra', () => {
  test('senza veicoli chiede di aprire l\'app', async () => {
    const db = await freshDb();
    expect(await loadWidgetModel(db, TODAY)).toEqual({ kind: 'message', text: MESSAGES.start });
  });

  test('il veicolo selezionato e le sue prossime scadenze, senza importi, targa o note', async () => {
    const db = await freshDb();
    await addCar(db, 'Punto');
    const rio = await addCar(db, 'Rio');
    const bollo = await createDeadline(db, rio, deadline('bollo', '2026-12-20'));
    await createDeadline(db, rio, deadline('revisione', '2028-02-29'));
    await createDeadline(db, rio, deadline('assicurazione', null)); // da completare: non compare
    await setSetting(db, SETTING_KEYS.selectedVehicleId, rio);

    const model = await loadWidgetModel(db, TODAY);
    expect(model.kind).toBe('vehicle');
    if (model.kind !== 'vehicle') return;
    expect(model.vehicleName).toBe('Rio');
    expect(model.rows.map((r) => [r.title, r.status, r.statusText])).toEqual([
      ['Bollo', 'in_arrivo', 'In arrivo'],
      ['Revisione', 'ok', 'OK'],
    ]);
    expect(model.rows.map((r) => [r.kind, r.summary])).toEqual([
      ['scadenza', 'tra 12 giorni · 20/12/2026'],
      ['scadenza', 'tra 14 mesi · 29/02/2028'],
    ]);
    // Toccando la riga si apre proprio quella scadenza.
    expect(model.rows[0] && widgetTargetPath(model.rows[0])).toBe(`scadenze?apri=scadenza-${bollo}`);
    // Icona e colore dell'ambito, come nella scheda Scadenze.
    expect(model.rows.map((r) => [r.icon, r.accent])).toEqual([
      ['payments', 'olive'],
      ['fact_check', 'purple'],
    ]);
    expect(model.incompleteCount).toBe(1);
    const shown = JSON.stringify(model);
    expect(shown).not.toMatch(/€|XX000XX|nota privata/);
  });

  test('se il veicolo selezionato non c\'è più, il primo attivo (gli archiviati no)', async () => {
    const db = await freshDb();
    const punto = await addCar(db, 'Punto');
    await addCar(db, 'Rio');
    await setVehicleArchived(db, punto, true);
    await setSetting(db, SETTING_KEYS.selectedVehicleId, 'non-esiste');
    const model = await loadWidgetModel(db, TODAY);
    expect(model.kind === 'vehicle' ? model.vehicleName : null).toBe('Rio');
  });

  test('piani: icona della categoria, anche di quelle tue lette dal database (ad app chiusa)', async () => {
    const db = await freshDb();
    const punto = await addCar(db, 'Punto');
    const wash = await createCustomCategory(db, { name: 'Lavaggio', icon: 'local_car_wash', color: null });
    const plan = (name: string, category: string, baselineDate: string) =>
      createPlan(db, punto, {
        name,
        category: category as 'altro',
        intervalKm: null,
        intervalMonths: 3,
        baselineDate,
        baselineKm: null,
        notes: null,
        serviceSlot: 'parte',
      });
    await plan('Pastiglie', 'freni', '2026-10-01');
    await plan('Lavaggio completo', wash, '2026-11-01');
    const model = await loadWidgetModel(db, TODAY);
    expect(model.kind === 'vehicle' ? model.rows.map((r) => [r.title, r.icon, r.accent]) : null).toEqual([
      ['Pastiglie', 'stop_circle', 'pink'],
      ['Lavaggio completo', 'local_car_wash', null],
    ]);
  });

  test("colori e icone scelti dall'utente si vedono anche nel widget (P38)", async () => {
    const db = await freshDb();
    const punto = await addCar(db, 'Punto');
    const wash = await createCustomCategory(db, { name: 'Lavaggio', icon: 'local_car_wash', color: 'sky' });
    await setBuiltInCategoryLook(db, 'freni', { icon: 'warning', color: 'teal' });
    const plan = (name: string, category: string, baselineDate: string) =>
      createPlan(db, punto, {
        name,
        category: category as 'altro',
        intervalKm: null,
        intervalMonths: 3,
        baselineDate,
        baselineKm: null,
        notes: null,
        serviceSlot: 'parte',
      });
    await plan('Pastiglie', 'freni', '2026-10-01');
    await plan('Lavaggio completo', wash, '2026-11-01');
    const model = await loadWidgetModel(db, TODAY);
    expect(model.kind === 'vehicle' ? model.rows.map((r) => [r.title, r.icon, r.accent]) : null).toEqual([
      ['Pastiglie', 'warning', 'teal'],
      ['Lavaggio completo', 'local_car_wash', 'sky'],
    ]);
  });

  test('database di un\'altra versione: chiede di aprire l\'app', async () => {
    const db = await freshDb();
    await addCar(db, 'Punto');
    await db.execAsync('PRAGMA user_version = 5');
    expect(await loadWidgetModel(db, TODAY)).toEqual({ kind: 'message', text: MESSAGES.update });
  });

  test('legge soltanto: funziona anche con il database in sola lettura', async () => {
    const db = await freshDb();
    const punto = await addCar(db, 'Punto');
    await createDeadline(db, punto, deadline('bollo', '2027-01-31'));
    await db.execAsync('PRAGMA query_only = ON');
    const model = await loadWidgetModel(db, TODAY);
    expect(model.kind === 'vehicle' ? model.rows.map((r) => r.title) : null).toEqual(['Bollo']);
  });

  test('quanto manca e la data, tutte e due', () => {
    expect(spanText(TODAY, '2026-12-09')).toBe('1 giorno');
    expect(spanText(TODAY, '2027-02-06')).toBe('60 giorni');
    expect(spanText(TODAY, '2027-02-08')).toBe('2 mesi');
    expect(spanText(TODAY, '2028-11-08')).toBe('23 mesi');
    expect(spanText(TODAY, '2029-02-15')).toBe('2 anni');
    expect(whenText('2026-12-08', TODAY)).toBe('scade oggi · 08/12/2026');
    expect(whenText('2026-12-05', TODAY, { feminine: true })).toBe('scaduta da 3 giorni · 05/12/2026');
    expect(whenText('2027-05-15', TODAY, { tyres: true })).toBe('da montare entro 5 mesi · 15/05/2027');
    expect(whenText('2026-12-01', TODAY, { tyres: true })).toBe('da montare, in ritardo di 7 giorni · 01/12/2026');
  });

  test('mesi e anni: contano solo quelli compiuti (P103)', () => {
    // Esatti, e il giorno prima.
    expect(spanText('2026-12-27', '2027-06-27')).toBe('6 mesi');
    expect(spanText('2026-12-27', '2027-06-26')).toBe('5 mesi');
    expect(spanText('2026-12-27', '2027-12-27')).toBe('12 mesi');
    expect(spanText('2026-12-27', '2027-12-26')).toBe('11 mesi');
    expect(spanText('2026-12-27', '2028-12-27')).toBe('2 anni');
    expect(spanText('2026-12-27', '2028-12-26')).toBe('23 mesi');
    expect(spanText('2026-12-27', '2029-12-27')).toBe('3 anni');
    expect(spanText('2026-12-27', '2029-12-26')).toBe('2 anni');
    // Il caso della revisione: 5 anni e 9 mesi non sono 6 anni.
    expect(spanText('2021-03-10', '2026-12-27')).toBe('5 anni');
    // Fine mese: dal 31/12 al 28/02 sono due mesi; a 61 giorni senza due mesi restano i giorni.
    expect(spanText('2026-12-31', '2027-03-02')).toBe('2 mesi');
    expect(spanText('2027-07-01', '2027-08-31')).toBe('61 giorni');
  });

  test('piani: data e km insieme', async () => {
    const db = await freshDb();
    const punto = await addCar(db, 'Punto');
    const tagliando = await createPlan(db, punto, {
      name: 'Tagliando',
      category: 'tagliando',
      intervalKm: 15_000,
      intervalMonths: 12,
      baselineDate: '2026-12-01',
      baselineKm: 100_000,
      notes: null,
      serviceSlot: 'parte',
    });
    const model = await loadWidgetModel(db, TODAY);
    expect(model.kind === 'vehicle' ? model.rows.map((r) => [r.kind, r.summary]) : null).toEqual([
      ['piano', 'tra 11 mesi · 01/12/2027 o tra 15.000 km'],
    ]);
    // Toccando la riga si apre proprio quel piano.
    const row = model.kind === 'vehicle' ? model.rows[0] : undefined;
    expect(row && widgetTargetPath(row)).toBe(`scadenze?apri=piano-${tagliando}`);
  });

  test('tagliando: se scade prima un suo pezzo, il nome va nel titolo e sotto restano data e km', async () => {
    const db = await freshDb();
    const punto = await addCar(db, 'Punto');
    const plan = (name: string, serviceSlot: 'tagliando' | 'ogni', baselineDate: string) =>
      createPlan(db, punto, {
        name,
        category: 'tagliando',
        intervalKm: 15_000,
        intervalMonths: 12,
        baselineDate,
        baselineKm: 100_000,
        notes: null,
        serviceSlot,
      });
    const rows = async () => {
      const model = await loadWidgetModel(db, TODAY);
      return model.kind === 'vehicle' ? model.rows.map((r) => [r.title, r.status, r.summary]) : null;
    };
    await plan('Tagliando', 'tagliando', '2026-12-01');
    expect(await rows()).toEqual([['Tagliando', 'ok', 'tra 11 mesi · 01/12/2027 o tra 15.000 km']]);
    await plan('Filtro aria', 'ogni', '2025-12-20');
    expect(await rows()).toEqual([['Tagliando · Filtro aria', 'in_arrivo', 'tra 12 giorni · 20/12/2026 o tra 15.000 km']]);
    await plan('Candele', 'ogni', '2025-12-01');
    expect(await rows()).toEqual([['Tagliando · Candele', 'scaduto', 'da 7 giorni · 01/12/2026']]);
  });

  test('quante scadenze entrano in base all\'altezza', () => {
    expect(rowsThatFit(80)).toBe(1);
    expect(rowsThatFit(110)).toBe(1);
    expect(rowsThatFit(190)).toBe(3); // 4×2 su un telefono a 450 dpi
    expect(rowsThatFit(200)).toBe(3);
    expect(rowsThatFit(400)).toBe(7);
  });
});
