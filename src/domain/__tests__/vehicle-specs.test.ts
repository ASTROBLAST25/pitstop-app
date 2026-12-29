/** Test: scheda tecnica dell'auto, controlli e testo da condividere (SPEC.md P124). */
import {
  filledGroups,
  hasSpecs,
  parseSpecs,
  SPEC_FIELDS,
  SPEC_GROUPS,
  specErrorText,
  specGroupSummary,
  specLines,
  specsDraft,
  specsMessage,
  validateSpecs,
  type SpecField,
  type SpecGroup,
  type VehicleSpecs,
} from '../vehicle-specs';

const CAR = { make: 'Fiat', model: 'Panda 1.2', year: 2019 };
const FULL: VehicleSpecs = {
  tyreSummer: '185/55 R15 82H',
  tyreWinter: '175/65 R14 82T',
  pressureFront: '2,2',
  pressureRear: '2,0',
  oilType: '5W-40',
  oilLiters: '3,2',
  batteryAh: '50',
  batteryA: '420',
  bulbLow: 'H7',
  bulbPlate: 'C5W',
  wiperDriver: '60',
  notes: 'Vernice 249',
};
const check = (values: Partial<Record<SpecField, string>>) => validateSpecs({ ...specsDraft({}), ...values });
const spaces = (text: string) => text.replace(/\u00a0/g, ' ');

test('ogni voce sta in un gruppo, una volta sola', () => {
  expect(SPEC_GROUPS.flatMap((g) => g.fields).sort()).toEqual(Object.keys(SPEC_FIELDS).sort());
});

describe('controlli', () => {
  test('tutto vuoto o solo spazi va bene e non salva niente', () => {
    expect(check({ oilType: '   ', pressureFront: ' ' })).toEqual({ ok: true, value: {} });
  });

  test('gli esempi scritti nelle caselle sono validi', () => {
    const examples = Object.fromEntries(Object.entries(SPEC_FIELDS).map(([f, i]) => [f, i.placeholder.replace('Es. ', '')]));
    expect(check(examples).ok).toBe(true);
  });

  test('il punto diventa virgola e gli spazi intorno si tolgono', () => {
    expect(check({ pressureFront: ' 2.2 ', oilType: ' 5W-40 ' })).toEqual({ ok: true, value: { pressureFront: '2,2', oilType: '5W-40' } });
  });

  test.each<[SpecField, string]>([
    ['pressureFront', '22'],
    ['pressureRear', '0,9'],
    ['pressureRear', 'due'],
    ['pressureFront', '-2'],
    ['pressureFront', '2,2,2'],
    ['oilLiters', '0'],
    ['oilLiters', '3200'],
    ['batteryAh', '50,5'],
    ['batteryA', '4'],
    ['wiperDriver', '600'],
  ])('%s «%s» si ferma con un errore', (field, text) => {
    const result = check({ [field]: text });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(Object.keys(result.errors)).toEqual([field]);
  });

  test("l'errore dice i limiti e un esempio", () => {
    const pressure = check({ pressureFront: '22' });
    const liters = check({ oilLiters: '99' });
    const battery = check({ batteryA: '4,5' });
    expect(!pressure.ok && pressure.errors.pressureFront).toBe('Scrivi un numero tra 1 e 6 bar, es. 2,2.');
    expect(specErrorText('pressureFront', 'Scrivi un numero.')).toBe('Gomme, davanti: scrivi un numero.');
    expect(!liters.ok && liters.errors.oilLiters).toBe('Scrivi un numero tra 0,5 e 30 litri, es. 3,2.');
    expect(!battery.ok && battery.errors.batteryA).toBe('Scrivi un numero intero tra 50 e 2000 A, es. 420.');
  });

  test('testi troppo lunghi', () => {
    expect(check({ bulbLow: 'x'.repeat(61) }).ok).toBe(false);
    expect(check({ notes: 'x'.repeat(500) }).ok).toBe(true);
    expect(check({ notes: 'x'.repeat(501) }).ok).toBe(false);
  });
});

describe('lettura dal database', () => {
  test('andata e ritorno', () => {
    expect(parseSpecs(JSON.stringify(FULL))).toEqual(FULL);
  });

  test.each([null, '', 'rotto{', '[]', '"testo"', 'null', '3'])('%s → scheda vuota', (json) => {
    expect(hasSpecs(parseSpecs(json))).toBe(false);
  });

  test('voci sconosciute, vuote o non di testo si saltano', () => {
    expect(parseSpecs('{"oilType":"5W-40","futuro":"x","batteryAh":50,"notes":"  "}')).toEqual({ oilType: '5W-40' });
  });
});

describe('pagina', () => {
  test('solo i gruppi e le righe scritte', () => {
    expect(filledGroups({ pressureRear: '2,0', bulbFog: 'H11' })).toEqual(['gomme', 'lampadine']);
    expect(filledGroups({})).toEqual([]);
    expect(specLines(FULL, 'gomme').map((l) => [l.label, spaces(l.value)])).toEqual([
      ['Estive o 4 stagioni', '185/55 R15 82H'],
      ['Invernali', '175/65 R14 82T'],
      ['Pressione', 'davanti 2,2 bar, dietro 2,0 bar'],
    ]);
    expect(specLines(FULL, 'olio').map((l) => [l.label, spaces(l.value)])).toEqual([['Tipo', '5W-40'], ['Quantità', '3,2 litri']]);
    expect(specLines(FULL, 'spazzole').map((l) => [l.label, spaces(l.value)])).toEqual([['Lato guida', '60 cm']]);
  });

  test('riassunto accanto alla spunta', () => {
    expect(spaces(specGroupSummary(FULL, 'gomme'))).toBe('185/55 R15 82H, invernali 175/65 R14 82T, davanti 2,2 bar, dietro 2,0 bar');
    expect(spaces(specGroupSummary(FULL, 'batteria'))).toBe('50 Ah, 420 A');
  });
});

describe('messaggio', () => {
  const message = (chosen: SpecGroup[], specs = FULL) => spaces(specsMessage(CAR, specs, new Set(chosen)));

  test('solo i gruppi scelti, nell’ordine della pagina', () => {
    expect(message(['olio', 'gomme'])).toBe(
      [
        'Fiat Panda 1.2 (2019)',
        'Gomme estive o 4 stagioni: 185/55 R15 82H',
        'Gomme invernali: 175/65 R14 82T',
        'Pressione gomme: davanti 2,2 bar, dietro 2,0 bar',
        'Olio motore: 5W-40, 3,2 litri',
      ].join('\n'),
    );
  });

  test('lampadine, spazzole e note', () => {
    expect(message(['lampadine', 'spazzole', 'note'])).toBe(
      ['Fiat Panda 1.2 (2019)', 'Lampadine: anabbaglianti H7, luce targa C5W', 'Spazzole tergicristallo: lato guida 60 cm', 'Note: Vernice 249'].join('\n'),
    );
  });

  test('un gruppo scelto ma vuoto non compare; senza anno niente parentesi', () => {
    expect(specsMessage({ ...CAR, year: null }, { batteryAh: '50' }, new Set<SpecGroup>(['olio', 'batteria']))).toBe('Fiat Panda 1.2\nBatteria: 50\u00a0Ah');
  });

  test("non contiene mai la targa né il nome dato all'auto", () => {
    const car = { ...CAR, plate: 'FT001AA', name: 'Nome segreto' };
    const text = specsMessage(car, FULL, new Set(SPEC_GROUPS.map((g) => g.key)));
    expect(text).not.toMatch(/FT001AA|Nome segreto/);
  });
});
