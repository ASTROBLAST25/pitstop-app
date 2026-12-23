/**
 * Veicolo: tipi, etichette e validazione dei dati inseriti (SPEC.md §5.3, tabella vehicles).
 * I km attuali NON sono un campo del veicolo: si calcolano dalle letture (vedi odometer.ts).
 */
import { isValidIsoDate, type IsoDate } from './clock';
import { parseIntegerInput } from './format';
import type { TimingDrive } from './standard-plans';

export type FuelType = 'benzina' | 'diesel' | 'benzina_gpl' | 'altro';

export const FUEL_TYPES: readonly FuelType[] = ['benzina', 'diesel', 'benzina_gpl', 'altro'];

export const FUEL_LABELS: Record<FuelType, string> = {
  benzina: 'Benzina',
  diesel: 'Diesel',
  benzina_gpl: 'Benzina + GPL',
  altro: 'Altro (metano, elettrico…)',
};

/** Dopo «per»: "un'auto a benzina", "un'auto diesel"; con «Altro» si dice solo "questa auto". */
export function forCarText(fuel: FuelType): string {
  if (fuel === 'altro') return 'questa auto';
  return `un'auto ${{ benzina: 'a benzina', diesel: 'diesel', benzina_gpl: 'a benzina e GPL' }[fuel]}`;
}

export interface Vehicle {
  id: string;
  name: string;
  make: string;
  model: string;
  year: number | null;
  fuelType: FuelType;
  plate: string | null;
  registrationDate: IsoDate | null;
  templateKey: string | null;
  /** Distribuzione (v1.1): null = non indicata ("non lo so"). */
  timingDrive: TimingDrive | null;
  /** AdBlue (v1.1): conta solo per il diesel. */
  hasAdblue: boolean;
  archived: boolean;
  notes: string | null;
  /** Foto dell'auto (v1.4, P62): nome del file in allegati/, null = nessuna. */
  photoFile: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Valori del modulo così come li scrive l'utente (tutti testi). */
export interface VehicleDraft {
  name: string;
  make: string;
  model: string;
  yearText: string;
  fuelType: FuelType | null;
  plateText: string;
  registrationDate: IsoDate | null;
  notes: string;
  /** Km attuali: obbligatori alla creazione. */
  kmText: string;
  /** Distribuzione: "non_so" = non indicata. */
  timingDrive: TimingDrive | 'non_so';
  hasAdblue: boolean;
}

/** Dati del veicolo pronti per il database. */
export interface VehicleInput {
  name: string;
  make: string;
  model: string;
  year: number | null;
  fuelType: FuelType;
  plate: string | null;
  registrationDate: IsoDate | null;
  notes: string | null;
  timingDrive: TimingDrive | null;
  hasAdblue: boolean;
}

export type VehicleField = keyof VehicleDraft;

export type VehicleValidation =
  | { ok: true; value: VehicleInput; km: number | null }
  | { ok: false; errors: Partial<Record<VehicleField, string>> };

export const MAX_KM = 2_000_000;
const MIN_YEAR = 1900;

/** Targa in maiuscolo, senza spazi né trattini: "ab 123-cd" → "AB123CD". Vuota → null. */
export function normalizePlate(text: string): string | null {
  const cleaned = text.replace(/[\s-]/g, '').toUpperCase();
  return cleaned.length > 0 ? cleaned : null;
}

function emptyToNull(text: string): string | null {
  const trimmed = text.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Controlla il modulo del veicolo.
 * @param requireKm true alla creazione (i km iniziali sono obbligatori) o quando i km sono modificabili.
 * @param todayDate data di oggi, per rifiutare immatricolazioni nel futuro.
 */
export function validateVehicleDraft(
  draft: VehicleDraft,
  options: { requireKm: boolean; today: IsoDate },
): VehicleValidation {
  const errors: Partial<Record<VehicleField, string>> = {};

  const name = draft.name.trim();
  if (!name) errors.name = 'Inserisci un nome breve, es. «Punto».';
  else if (name.length > 40) errors.name = 'Al massimo 40 caratteri.';

  const make = draft.make.trim();
  if (!make) errors.make = 'Inserisci la marca.';

  const model = draft.model.trim();
  if (!model) errors.model = 'Inserisci il modello.';

  let year: number | null = null;
  if (draft.yearText.trim()) {
    year = parseIntegerInput(draft.yearText);
    const maxYear = Number(options.today.slice(0, 4)) + 1;
    if (year === null || year < MIN_YEAR || year > maxYear) {
      errors.yearText = `Anno non valido (tra ${MIN_YEAR} e ${maxYear}).`;
    }
  }

  if (!draft.fuelType) errors.fuelType = "Scegli l'alimentazione.";

  const plate = normalizePlate(draft.plateText);
  if (plate !== null && !/^[A-Z0-9]{2,10}$/.test(plate)) {
    errors.plateText = 'La targa può contenere solo lettere e numeri (da 2 a 10).';
  }

  const registrationDate = draft.registrationDate;
  if (registrationDate !== null) {
    if (!isValidIsoDate(registrationDate)) errors.registrationDate = 'Data non valida.';
    else if (registrationDate > options.today) {
      errors.registrationDate = "La data di immatricolazione non può essere nel futuro.";
    }
  }

  let km: number | null = null;
  if (options.requireKm) {
    km = parseIntegerInput(draft.kmText);
    if (!draft.kmText.trim()) errors.kmText = 'Inserisci i km attuali del contachilometri.';
    else if (km === null || km > MAX_KM) errors.kmText = 'Km non validi: scrivi solo numeri, es. 193000.';
  }

  const notes = emptyToNull(draft.notes);
  if (notes !== null && notes.length > 500) errors.notes = 'Al massimo 500 caratteri.';

  if (Object.keys(errors).length > 0) return { ok: false, errors };

  return {
    ok: true,
    value: {
      name,
      make,
      model,
      year,
      fuelType: draft.fuelType as FuelType,
      plate,
      registrationDate,
      notes,
      timingDrive: draft.timingDrive === 'non_so' ? null : draft.timingDrive,
      // L'AdBlue c'è solo nel diesel: cambiando alimentazione la risposta non resta appesa.
      hasAdblue: draft.fuelType === 'diesel' && draft.hasAdblue,
    },
    km,
  };
}

/** "Fiat Grande Punto 1.4 8V GPL · 2011". */
/**
 * Se due nomi di veicolo sono uguali per l'avviso «nome già usato» (scelta dell'utente del 13/12/2026,
 * SPEC P55): senza spazi in più e senza badare alle maiuscole ("grande  punto" = "Grande Punto").
 */
export function sameVehicleName(a: string, b: string): boolean {
  const norm = (text: string) => text.trim().replace(/\s+/g, ' ').toLocaleLowerCase('it');
  return norm(a) !== '' && norm(a) === norm(b);
}

export function vehicleDescription(vehicle: Pick<Vehicle, 'make' | 'model' | 'year'>): string {
  const base = `${vehicle.make} ${vehicle.model}`.trim();
  return vehicle.year ? `${base} · ${vehicle.year}` : base;
}
