/**
 * Scheda tecnica dell'auto (SPEC P124, scelte dell'utente del 29/12/2026): i dati da dire al gommista o
 * al ricambista. Tutti facoltativi. Si salvano come testo già controllato, in una colonna sola
 * (vehicles.specs, JSON): aggiungere una voce non richiede di cambiare il database.
 */
import type { Vehicle } from './vehicle';

export type SpecField =
  | 'tyreSummer'
  | 'tyreWinter'
  | 'pressureFront'
  | 'pressureRear'
  | 'oilType'
  | 'oilLiters'
  | 'batteryAh'
  | 'batteryA'
  | 'bulbLow'
  | 'bulbHigh'
  | 'bulbPosition'
  | 'bulbIndicator'
  | 'bulbStop'
  | 'bulbReverse'
  | 'bulbPlate'
  | 'bulbFog'
  | 'wiperDriver'
  | 'wiperPassenger'
  | 'wiperRear'
  | 'notes';

/** Solo le voci scritte: quelle vuote non ci sono. */
export type VehicleSpecs = Partial<Record<SpecField, string>>;
export type SpecsDraft = Record<SpecField, string>;

export type SpecGroup = 'gomme' | 'olio' | 'batteria' | 'lampadine' | 'spazzole' | 'note';

interface FieldInfo {
  label: string;
  /** Come si cita nel testo, dopo le altre voci: "anabbaglianti H7". */
  short?: string;
  placeholder: string;
  unit?: string;
  /** Presente = numero, tra min e max. */
  range?: { min: number; max: number; decimals: boolean };
}

const PRESSURE = { min: 1, max: 6, decimals: true };
const WIPER = { min: 15, max: 100, decimals: true };

export const SPEC_FIELDS: Record<SpecField, FieldInfo> = {
  tyreSummer: { label: 'Estive o 4 stagioni', placeholder: 'Es. 185/55 R15 82H' },
  tyreWinter: { label: 'Invernali', short: 'invernali', placeholder: 'Es. 175/65 R14 82T' },
  pressureFront: { label: 'Davanti (bar)', short: 'davanti', placeholder: 'Es. 2,2', unit: 'bar', range: PRESSURE },
  pressureRear: { label: 'Dietro (bar)', short: 'dietro', placeholder: 'Es. 2,0', unit: 'bar', range: PRESSURE },
  oilType: { label: 'Tipo', placeholder: 'Es. 5W-40 ACEA C3' },
  oilLiters: { label: 'Quantità (litri)', placeholder: 'Es. 3,2', unit: 'litri', range: { min: 0.5, max: 30, decimals: true } },
  batteryAh: { label: 'Capacità (Ah)', placeholder: 'Es. 50', unit: 'Ah', range: { min: 5, max: 300, decimals: false } },
  batteryA: { label: 'Spunto (A)', placeholder: 'Es. 420', unit: 'A', range: { min: 50, max: 2000, decimals: false } },
  bulbLow: { label: 'Anabbaglianti', short: 'anabbaglianti', placeholder: 'Es. H7' },
  bulbHigh: { label: 'Abbaglianti', short: 'abbaglianti', placeholder: 'Es. H1' },
  bulbPosition: { label: 'Posizione', short: 'posizione', placeholder: 'Es. W5W' },
  bulbIndicator: { label: 'Frecce', short: 'frecce', placeholder: 'Es. PY21W' },
  bulbStop: { label: 'Stop', short: 'stop', placeholder: 'Es. P21/5W' },
  bulbReverse: { label: 'Retromarcia', short: 'retromarcia', placeholder: 'Es. P21W' },
  bulbPlate: { label: 'Luce targa', short: 'luce targa', placeholder: 'Es. C5W' },
  bulbFog: { label: 'Fendinebbia', short: 'fendinebbia', placeholder: 'Es. H11' },
  wiperDriver: { label: 'Lato guida (cm)', short: 'lato guida', placeholder: 'Es. 60', unit: 'cm', range: WIPER },
  wiperPassenger: { label: 'Passeggero (cm)', short: 'passeggero', placeholder: 'Es. 40', unit: 'cm', range: WIPER },
  wiperRear: { label: 'Dietro (cm)', short: 'dietro', placeholder: 'Es. 30', unit: 'cm', range: WIPER },
  notes: { label: 'Note', placeholder: 'Es. codice della vernice, bulloni antifurto…' },
};

export const BULB_FIELDS = [
  'bulbLow',
  'bulbHigh',
  'bulbPosition',
  'bulbIndicator',
  'bulbStop',
  'bulbReverse',
  'bulbPlate',
  'bulbFog',
] as const satisfies readonly SpecField[];

export const SPEC_GROUPS: readonly { key: SpecGroup; title: string; fields: readonly SpecField[] }[] = [
  { key: 'gomme', title: 'Gomme', fields: ['tyreSummer', 'tyreWinter', 'pressureFront', 'pressureRear'] },
  { key: 'olio', title: 'Olio motore', fields: ['oilType', 'oilLiters'] },
  { key: 'batteria', title: 'Batteria', fields: ['batteryAh', 'batteryA'] },
  { key: 'lampadine', title: 'Lampadine', fields: BULB_FIELDS },
  { key: 'spazzole', title: 'Spazzole tergicristallo', fields: ['wiperDriver', 'wiperPassenger', 'wiperRear'] },
  { key: 'note', title: 'Note', fields: ['notes'] },
];

const ALL_FIELDS = Object.keys(SPEC_FIELDS) as SpecField[];
export const MAX_SPEC_TEXT = 60;
export const MAX_SPEC_NOTES = 500;

/** Legge la colonna del database. Quello che non si capisce si salta: la pagina si apre comunque. */
export function parseSpecs(json: string | null): VehicleSpecs {
  if (!json) return {};
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return {};
  }
  if (typeof raw !== 'object' || raw === null) return {};
  const values = raw as Record<string, unknown>;
  const specs: VehicleSpecs = {};
  for (const field of ALL_FIELDS) {
    const value = values[field];
    if (typeof value === 'string' && value.trim()) specs[field] = value;
  }
  return specs;
}

export function hasSpecs(specs: VehicleSpecs): boolean {
  return ALL_FIELDS.some((f) => specs[f]);
}

export function specsDraft(specs: VehicleSpecs): SpecsDraft {
  return Object.fromEntries(ALL_FIELDS.map((f) => [f, specs[f] ?? ''])) as SpecsDraft;
}

export type SpecsValidation =
  | { ok: true; value: VehicleSpecs }
  | { ok: false; errors: Partial<Record<SpecField, string>> };

export function validateSpecs(draft: SpecsDraft): SpecsValidation {
  const errors: Partial<Record<SpecField, string>> = {};
  const value: VehicleSpecs = {};
  for (const field of ALL_FIELDS) {
    const text = draft[field].trim();
    if (!text) continue;
    const { range, placeholder, unit } = SPEC_FIELDS[field];
    if (!range) {
      const max = field === 'notes' ? MAX_SPEC_NOTES : MAX_SPEC_TEXT;
      if (text.length > max) errors[field] = `Al massimo ${max} caratteri.`;
      else value[field] = text;
      continue;
    }
    const pattern = range.decimals ? /^\d{1,4}([.,]\d{1,2})?$/ : /^\d{1,4}$/;
    const number = pattern.test(text) ? Number(text.replace(',', '.')) : null;
    if (number === null || number < range.min || number > range.max) {
      const limits = `tra ${String(range.min).replace('.', ',')} e ${range.max}`;
      errors[field] = `Scrivi un numero ${range.decimals ? '' : 'intero '}${limits} ${unit}, ${placeholder.toLowerCase()}.`;
    } else value[field] = text.replace('.', ',');
  }
  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, value };
}

/** L'errore nella finestra «Controlla i dati», dove la casella non si vede: "Gomme, davanti: scrivi…". */
export function specErrorText(field: SpecField, error: string): string {
  const { title } = SPEC_GROUPS.find((g) => g.fields.includes(field))!;
  return `${title}, ${plainLabel(field).toLowerCase()}: ${error[0].toLowerCase()}${error.slice(1)}`;
}

/** Senza l'unità tra parentesi, che serve solo sopra le caselle. */
function plainLabel(field: SpecField): string {
  return SPEC_FIELDS[field].label.replace(/ \(.*\)$/, '');
}

export interface SpecLine {
  label: string;
  value: string;
}

function withUnit(specs: VehicleSpecs, field: SpecField): string | null {
  const value = specs[field];
  if (!value) return null;
  const { unit } = SPEC_FIELDS[field];
  // Lo spazio tra numero e unità non va a capo.
  return unit ? `${value}\u00a0${unit}` : value;
}

function joined(specs: VehicleSpecs, fields: readonly SpecField[]): string {
  return fields
    .flatMap((field) => {
      const value = withUnit(specs, field);
      if (!value) return [];
      const { short } = SPEC_FIELDS[field];
      return [short ? `${short} ${value}` : value];
    })
    .join(', ');
}

/** Le righe scritte di un gruppo, per la pagina. Vuoto = il gruppo non si mostra. */
export function specLines(specs: VehicleSpecs, group: SpecGroup): SpecLine[] {
  const { fields } = SPEC_GROUPS.find((g) => g.key === group)!;
  const line = (label: string, value: string): SpecLine[] => (value ? [{ label, value }] : []);
  if (group === 'gomme') {
    return [
      ...line(SPEC_FIELDS.tyreSummer.label, specs.tyreSummer ?? ''),
      ...line(SPEC_FIELDS.tyreWinter.label, specs.tyreWinter ?? ''),
      ...line('Pressione', joined(specs, ['pressureFront', 'pressureRear'])),
    ];
  }
  return fields.flatMap((f) => line(plainLabel(f), withUnit(specs, f) ?? ''));
}

export function filledGroups(specs: VehicleSpecs): SpecGroup[] {
  return SPEC_GROUPS.filter((g) => g.fields.some((f) => specs[f])).map((g) => g.key);
}

/** Un gruppo in poche parole, una riga per dato: "Olio motore: 5W-40 ACEA C3, 3,2 litri". */
export function specGroupText(specs: VehicleSpecs, group: SpecGroup): string {
  const { title, fields } = SPEC_GROUPS.find((g) => g.key === group)!;
  if (group === 'gomme') {
    return specLines(specs, group)
      .map((l) => (l.label === 'Pressione' ? `Pressione gomme: ${l.value}` : `Gomme ${l.label.toLowerCase()}: ${l.value}`))
      .join('\n');
  }
  return `${title}: ${joined(specs, fields)}`;
}

/** Lo stesso contenuto accanto alla spunta, dove il nome del gruppo c'è già. */
export function specGroupSummary(specs: VehicleSpecs, group: SpecGroup): string {
  const { fields } = SPEC_GROUPS.find((g) => g.key === group)!;
  return joined(specs, fields);
}

/** Il messaggio da mandare: l'auto e i gruppi scelti. La targa non c'è mai. */
export function specsMessage(
  vehicle: Pick<Vehicle, 'make' | 'model' | 'year'>,
  specs: VehicleSpecs,
  chosen: ReadonlySet<SpecGroup>,
): string {
  const car = `${vehicle.make} ${vehicle.model}`.trim() + (vehicle.year ? ` (${vehicle.year})` : '');
  const groups = filledGroups(specs).filter((g) => chosen.has(g));
  return [car, ...groups.map((g) => specGroupText(specs, g))].join('\n');
}
