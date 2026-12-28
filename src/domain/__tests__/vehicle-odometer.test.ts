/**
 * Test: validazione del veicolo e coerenza delle letture km (SPEC.md §5.3, §7.1, CA-20).
 */
import { checkReading, conflictText, currentKm, suspiciousKmText, type Reading } from '../odometer';
import { normalizePlate, validateVehicleDraft, type VehicleDraft } from '../vehicle';

const TODAY = '2026-12-07';

function draft(overrides: Partial<VehicleDraft> = {}): VehicleDraft {
  return {
    name: 'Punto',
    make: 'Fiat',
    model: 'Grande Punto 1.4 8V GPL',
    yearText: '2011',
    fuelType: 'benzina_gpl',
    plateText: 'ab 123-cd',
    registrationDate: '2011-03-15',
    notes: '',
    kmText: '193.000',
    timingDrive: 'non_so',
    hasAdblue: false,
    ...overrides,
  };
}

describe('validateVehicleDraft', () => {
  it('accetta un veicolo completo e normalizza i valori', () => {
    const result = validateVehicleDraft(draft(), { requireKm: true, today: TODAY });
    expect(result).toEqual({
      ok: true,
      km: 193000,
      value: {
        name: 'Punto',
        make: 'Fiat',
        model: 'Grande Punto 1.4 8V GPL',
        year: 2011,
        fuelType: 'benzina_gpl',
        plate: 'AB123CD',
        registrationDate: '2011-03-15',
        notes: null,
        timingDrive: null,
        hasAdblue: false,
      },
    });
  });

  it("distribuzione e AdBlue: \"non lo so\" resta vuoto, l'AdBlue vale solo per il diesel", () => {
    const gpl = validateVehicleDraft(draft({ timingDrive: 'catena', hasAdblue: true }), { requireKm: true, today: TODAY });
    expect(gpl.ok && gpl.value).toMatchObject({ timingDrive: 'catena', hasAdblue: false });
    const diesel = validateVehicleDraft(draft({ fuelType: 'diesel', hasAdblue: true }), { requireKm: true, today: TODAY });
    expect(diesel.ok && diesel.value).toMatchObject({ timingDrive: null, hasAdblue: true });
  });

  it('segnala i campi obbligatori mancanti', () => {
    const result = validateVehicleDraft(draft({ name: ' ', make: '', model: '', fuelType: null, kmText: '' }), {
      requireKm: true,
      today: TODAY,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(Object.keys(result.errors).sort()).toEqual(['fuelType', 'kmText', 'make', 'model', 'name']);
    }
  });

  it('rifiuta immatricolazione nel futuro, anno fuori intervallo, targa con simboli', () => {
    const result = validateVehicleDraft(
      draft({ registrationDate: '2026-12-08', yearText: '1800', plateText: 'AB#12' }),
      { requireKm: true, today: TODAY },
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.registrationDate).toBeDefined();
      expect(result.errors.yearText).toBeDefined();
      expect(result.errors.plateText).toBeDefined();
    }
  });

  it('non chiede i km quando non sono modificabili', () => {
    const result = validateVehicleDraft(draft({ kmText: '' }), { requireKm: false, today: TODAY });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.km).toBeNull();
  });

  it('targa vuota → null', () => {
    expect(normalizePlate('  ')).toBeNull();
    expect(normalizePlate('ab 123-cd')).toBe('AB123CD');
  });
});

describe('letture km', () => {
  const readings: Reading[] = [
    { id: 'a', date: '2026-11-01', km: 190000 },
    { id: 'b', date: '2026-11-15', km: 191000 },
    { id: 'c', date: '2026-12-01', km: 193000 },
  ];

  it('km attuali = i più alti, con la data dell\'ultima lettura', () => {
    expect(currentKm(readings)).toEqual({ km: 193000, date: '2026-12-01' });
    expect(currentKm([])).toBeNull();
  });

  it('CA-20: rifiuta 190.000 km dopo una lettura di 191.000 km', () => {
    const result = checkReading(readings, { id: 'new', date: '2026-11-20', km: 190000 }, TODAY);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toBe('troppo-bassa');
      expect(result.message).toBe('Il 15/11/2026 risultano 191.000 km: una lettura successiva non può avere 190.000 km.');
    }
  });

  it('a parità di km il messaggio cita la lettura più recente, come «Ultimo dato» (P70)', () => {
    const same: Reading[] = [
      { id: 'r', date: '2026-12-08', km: 248382 },
      { id: 'i', date: '2026-12-14', km: 248382 },
    ];
    expect(currentKm(same)).toEqual({ km: 248382, date: '2026-12-14' });
    const result = checkReading(same, { id: '', date: '2026-12-14', km: 248000 }, '2026-12-14');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.message).toBe('Il 14/12/2026 risultano 248.382 km: lo stesso giorno non possono essere 248.000.');
    }
  });

  it('dice dove si corregge il dato vecchio, secondo da dove viene (P102)', () => {
    const text = (list: Reading[]) => {
      const result = checkReading(list, { id: '', date: '2026-12-05', km: 100 }, TODAY);
      return result.ok ? null : conflictText(result);
    };
    const old = (source: Reading['source']): Reading => ({ id: 's', date: '2026-12-01', km: 193000, source });
    const message = 'Il 01/12/2026 risultano 193.000 km: una lettura successiva non può avere 100 km.';
    expect(text([old('manuale')])).toBe(`${message} Se è sbagliato quel dato, eliminalo dallo Storico dei km.`);
    expect(text([old('intervento')])).toBe(`${message} Se è sbagliato quel dato, correggi l'intervento di quel giorno.`);
    expect(text([old('rifornimento')])).toBe(`${message} Se è sbagliato quel dato, correggi il rifornimento di quel giorno.`);
    // I km iniziali si correggono solo se non c'è altro.
    expect(text([old('iniziale')])).toBe(`${message} Se è sbagliato quel dato, correggi i km iniziali da «Modifica auto».`);
    expect(text([old('iniziale'), { id: 'x', date: '2026-12-02', km: 50 }])).toBe(message);
    expect(text(readings)).toBe(message);
  });

  it('rifiuta una lettura passata più alta di una successiva', () => {
    const result = checkReading(readings, { id: 'new', date: '2026-11-20', km: 195000 }, TODAY);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe('troppo-alta');
  });

  it('accetta una lettura coerente, anche nello stesso giorno di un\'altra', () => {
    expect(checkReading(readings, { id: 'new', date: '2026-12-01', km: 193000 }, TODAY)).toEqual({
      ok: true,
      suspicious: null,
    });
    expect(checkReading(readings, { id: 'new', date: '2026-11-20', km: 192000 }, TODAY).ok).toBe(true);
  });

  it('rifiuta le date nel futuro', () => {
    const result = checkReading(readings, { id: 'new', date: '2026-12-08', km: 194000 }, TODAY);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe('futuro');
  });

  it('chiede conferma oltre 1.500 km al giorno (es. 1.930.000 invece di 193.000)', () => {
    const result = checkReading(readings, { id: 'new', date: '2026-12-07', km: 1930000 }, TODAY);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.suspicious?.previous.id).toBe('c');
  });

  it('esclude sé stessa quando si modifica una lettura esistente', () => {
    const result = checkReading(readings, { id: 'c', date: '2026-12-01', km: 192500 }, TODAY);
    expect(result.ok).toBe(true);
  });
});

test('«Sei sicuro dei km?» ripete i km scritti e quelli di prima', () => {
  const previous: Reading = { id: 'a', date: '2026-12-15', km: 59432 };
  expect(suspiciousKmText(99432, { previous, kmPerDay: 3076.9 })).toBe(
    'Hai scritto 99.432 km, ma il 15/12/2026 risultavano 59.432 km: sarebbero 3.077 km al giorno. Controlla di non aver scritto una cifra in più.',
  );
});
