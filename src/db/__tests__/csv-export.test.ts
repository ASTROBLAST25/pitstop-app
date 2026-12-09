/**
 * Test dei file CSV dell'esportazione per Excel (SPEC.md §9.3, CA-23).
 */
import { createTestDb } from '@/test-utils/node-db';
import type { VehicleInput } from '@/domain/vehicle';

import { buildCsvFiles } from '../csv-export';
import { prepareDatabase } from '../database';
import { createDeadline, markDeadlineDone } from '../deadlines';
import { saveFuelEntry } from '../fuel';
import { createPlan } from '../plans';
import { saveServiceRecord } from '../services';
import { createVehicle, setVehicleArchived } from '../vehicles';

jest.mock('../ids', () => {
  let counter = 0;
  return { newId: () => `id-${++counter}` };
});

const VEHICLE: VehicleInput = {
  name: 'Punto',
  make: 'Fiat',
  model: 'Grande Punto 1.4 8V GPL',
  year: 2011,
  fuelType: 'benzina_gpl',
  timingDrive: null,
  hasAdblue: false,
  plate: null,
  registrationDate: '2011-03-15',
  notes: null,
};

/** Righe del file, senza BOM e senza la riga vuota finale. */
const lines = (text: string) => text.replace(/^﻿/, '').split('\r\n').slice(0, -1);

async function setup() {
  const db = createTestDb();
  await prepareDatabase(db);
  const punto = await createVehicle(db, VEHICLE, { initialKm: 190_000, today: '2026-01-10', planKeys: null });
  const vecchia = await createVehicle(db, { ...VEHICLE, name: 'Vecchia', fuelType: 'diesel', registrationDate: null }, {
    initialKm: 50_000,
    today: '2025-01-01',
    planKeys: null,
  });
  await setVehicleArchived(db, vecchia, true);

  const oil = await createPlan(db, punto, {
    name: 'Olio motore',
    category: 'olio_filtri',
    intervalKm: 15_000,
    intervalMonths: 12,
    baselineDate: null,
    baselineKm: null,
    notes: null,
    serviceSlot: 'parte',
  });
  await saveServiceRecord(db, {
    id: null,
    vehicleId: punto,
    input: {
      date: '2026-06-20',
      km: 193_500,
      category: 'olio_filtri',
      title: 'Olio; filtro "originale"',
      workshop: 'Officina Rossi',
      costCents: 123_450,
      notes: null,
    },
    addPhotos: [],
    planIds: [oil],
    removeAttachmentIds: [],
  });
  await saveFuelEntry(db, {
    id: null,
    vehicleId: punto,
    input: {
      date: '2026-12-01',
      km: 194_000,
      fuel: 'gpl',
      litersCl: 3512,
      totalCents: 2850,
      isFull: true,
      missedPrevious: false,
      station: 'Q8',
      notes: null,
    },
  });
  const insurance = await createDeadline(db, punto, {
    type: 'assicurazione', title: null, dueDate: '2026-11-30', recurrenceMonths: 12, isEstimated: false, notes: null,
  });
  await markDeadlineDone(db, insurance, { doneDate: '2026-11-28', amountCents: 41_000, nextDueDate: '2027-11-30' });
  return db;
}

describe('esportazione CSV', () => {
  it('cinque file, con intestazioni e valori nel formato di Excel', async () => {
    const db = await setup();
    const files = await buildCsvFiles(db, '2026-12-08');
    expect(files.map((f) => f.name)).toEqual(['veicoli.csv', 'interventi.csv', 'manutenzioni.csv', 'scadenze.csv', 'rifornimenti.csv']);
    for (const file of files) expect(file.text.startsWith('﻿')).toBe(true);
    const byName = Object.fromEntries(files.map((f) => [f.name, lines(f.text)]));

    // Veicoli: anche quelli archiviati.
    expect(byName['veicoli.csv']).toEqual([
      'Nome;Marca;Modello;Anno;Alimentazione;Targa;Immatricolazione;Km attuali;Archiviato;Note',
      'Punto;Fiat;Grande Punto 1.4 8V GPL;2011;Benzina + GPL;;15/03/2011;194000;no;',
      'Vecchia;Fiat;Grande Punto 1.4 8V GPL;2011;Diesel;;;50000;sì;',
    ]);

    // Interventi: testo con ; e virgolette tra virgolette, costo senza punto delle migliaia.
    expect(byName['interventi.csv']).toEqual([
      'Veicolo;Data;Km;Categoria;Descrizione;Officina;Costo (€);Scadenze aggiornate;Foto;Note',
      'Punto;20/06/2026;193500;Olio e filtri;"Olio; filtro ""originale""";Officina Rossi;1234,50;Olio motore;0;',
    ]);

    // Piani: ultima esecuzione dall'intervento collegato, scadenza calcolata a oggi.
    expect(byName['manutenzioni.csv'][0]).toBe(
      'Veicolo;Manutenzione;Categoria;Ogni km;Ogni mesi;Ultima esecuzione;Km ultima esecuzione;Scade il;Scade a km;Data stimata dei km;Stato al 08/12/2026;Note',
    );
    expect(byName['manutenzioni.csv'][1]).toMatch(/^Punto;Olio motore;Olio e filtri;15000;12;20\/06\/2026;193500;20\/06\/2027;208500;[^;]*;OK;$/);

    // Scadenze: quella pagata e la successiva aperta.
    expect(byName['scadenze.csv']).toEqual([
      'Veicolo;Tipo;Descrizione;Scadenza;Data stimata;Si ripete;Stato;Pagata o fatta il;Importo (€);Note',
      'Punto;Assicurazione;Assicurazione;30/11/2026;no;ogni anno;Pagata;28/11/2026;410,00;',
      'Punto;Assicurazione;Assicurazione;30/11/2027;no;ogni anno;OK;;;',
    ]);

    // Rifornimenti: litri e prezzo al litro con la virgola.
    expect(byName['rifornimenti.csv']).toEqual([
      'Veicolo;Data;Km;Carburante;Litri;Importo (€);Prezzo al litro (€);Pieno;Rifornimento saltato prima;Distributore;Note',
      'Punto;01/12/2026;194000;GPL;35,12;28,50;0,812;sì;no;Q8;',
    ]);
  });

  it('senza dati: solo le intestazioni', async () => {
    const db = createTestDb();
    await prepareDatabase(db);
    const files = await buildCsvFiles(db, '2026-12-08');
    for (const file of files) expect(lines(file.text)).toHaveLength(1);
  });
});
