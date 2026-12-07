/**
 * Interventi: categorie, validazione del modulo, suggerimenti delle officine,
 * raggruppamento per anno (SPEC.md §4.1 fase 2, §5.3 tabelle service_records e attachments).
 *
 * Le chiavi delle categorie coincidono con quelle dei piani del modello Fiat (templates.ts):
 * servono anche a proporre i piani della stessa categoria ("Piani eseguiti").
 */
import type { IconName } from '@/components/ui';

import { isValidIsoDate, type IsoDate } from './clock';
import { parseEuroInput, parseIntegerInput } from './format';
import { MAX_KM } from './vehicle';

export type ServiceCategory =
  | 'tagliando'
  | 'olio_filtri'
  | 'candele'
  | 'gomme'
  | 'freni'
  | 'distribuzione'
  | 'batteria'
  | 'impianto_gpl'
  | 'carrozzeria'
  | 'altro';

export const SERVICE_CATEGORIES: readonly { key: ServiceCategory; label: string; icon: IconName }[] = [
  { key: 'tagliando', label: 'Tagliando', icon: 'build' },
  { key: 'olio_filtri', label: 'Olio e filtri', icon: 'oil_barrel' },
  { key: 'candele', label: 'Candele', icon: 'bolt' },
  { key: 'gomme', label: 'Gomme', icon: 'tire_repair' },
  { key: 'freni', label: 'Freni', icon: 'stop_circle' },
  { key: 'distribuzione', label: 'Distribuzione e cinghie', icon: 'settings' },
  { key: 'batteria', label: 'Batteria', icon: 'battery_charging_full' },
  { key: 'impianto_gpl', label: 'Impianto GPL', icon: 'propane_tank' },
  { key: 'carrozzeria', label: 'Carrozzeria e vetri', icon: 'car_repair' },
  { key: 'altro', label: 'Altro', icon: 'more_horiz' },
];

/** Massimo di foto per intervento (SPEC.md §12, P12). */
export const MAX_PHOTOS = 10;
/** Importo massimo accettato: 100.000 €, per intercettare errori di battitura. */
export const MAX_COST_CENTS = 10_000_000;

function categoryInfo(key: string) {
  return SERVICE_CATEGORIES.find((c) => c.key === key) ?? SERVICE_CATEGORIES[SERVICE_CATEGORIES.length - 1];
}

export function categoryLabel(key: string): string {
  return categoryInfo(key).label;
}

export function categoryIcon(key: string): IconName {
  return categoryInfo(key).icon;
}

export function isServiceCategory(value: string): value is ServiceCategory {
  return SERVICE_CATEGORIES.some((c) => c.key === value);
}

export interface ServiceRecord {
  id: string;
  vehicleId: string;
  date: IsoDate;
  km: number;
  category: ServiceCategory;
  title: string;
  workshop: string | null;
  costCents: number | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Valori del modulo così come li scrive l'utente. */
export interface ServiceDraft {
  date: IsoDate | null;
  kmText: string;
  category: ServiceCategory | null;
  title: string;
  workshop: string;
  costText: string;
  notes: string;
}

/** Dati dell'intervento pronti per il database. */
export interface ServiceInput {
  date: IsoDate;
  km: number;
  category: ServiceCategory;
  title: string;
  workshop: string | null;
  costCents: number | null;
  notes: string | null;
}

export type ServiceField = keyof ServiceDraft;

export type ServiceValidation =
  | { ok: true; value: ServiceInput }
  | { ok: false; errors: Partial<Record<ServiceField, string>> };

function emptyToNull(text: string): string | null {
  const trimmed = text.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Controlla il modulo dell'intervento.
 * - Data e km obbligatori; data non nel futuro.
 * - Descrizione facoltativa: se vuota si usa il nome della categoria.
 * - Costo facoltativo (vuoto = non indicato).
 * La coerenza dei km con le altre letture si controlla a parte (odometer.ts, checkReading).
 */
export function validateServiceDraft(draft: ServiceDraft, options: { today: IsoDate }): ServiceValidation {
  const errors: Partial<Record<ServiceField, string>> = {};

  if (!draft.date) errors.date = 'Scegli la data.';
  else if (!isValidIsoDate(draft.date)) errors.date = 'Data non valida.';
  else if (draft.date > options.today) errors.date = 'La data non può essere nel futuro.';

  const km = parseIntegerInput(draft.kmText);
  if (!draft.kmText.trim()) errors.kmText = 'Inserisci i km del contachilometri.';
  else if (km === null || km > MAX_KM) errors.kmText = 'Km non validi: scrivi solo numeri, es. 193000.';

  if (!draft.category) errors.category = 'Scegli la categoria.';

  const title = draft.title.trim();
  if (title.length > 80) errors.title = 'Al massimo 80 caratteri.';

  const workshop = emptyToNull(draft.workshop);
  if (workshop !== null && workshop.length > 60) errors.workshop = 'Al massimo 60 caratteri.';

  let costCents: number | null = null;
  if (draft.costText.trim()) {
    costCents = parseEuroInput(draft.costText);
    if (costCents === null) errors.costText = 'Importo non valido: scrivi ad esempio 45,50.';
    else if (costCents > MAX_COST_CENTS) errors.costText = 'Importo troppo alto: controlla le cifre.';
  }

  const notes = emptyToNull(draft.notes);
  if (notes !== null && notes.length > 1000) errors.notes = 'Al massimo 1.000 caratteri.';

  if (Object.keys(errors).length > 0) return { ok: false, errors };

  const category = draft.category as ServiceCategory;
  return {
    ok: true,
    value: {
      date: draft.date as IsoDate,
      km: km as number,
      category,
      title: title || categoryLabel(category),
      workshop,
      costCents,
      notes,
    },
  };
}

/**
 * Suggerimenti per il campo Officina: le officine già usate che contengono il testo scritto
 * (maiuscole e minuscole non contano). Esclude quella identica al testo.
 * @param known officine già usate, dalla più recente
 */
export function filterWorkshopSuggestions(known: readonly string[], text: string, limit = 5): string[] {
  const query = text.trim().toLocaleLowerCase('it');
  return known
    .filter((name) => {
      const lower = name.toLocaleLowerCase('it');
      return lower !== query && lower.includes(query);
    })
    .slice(0, limit);
}

export interface YearSection<T> {
  year: string;
  totalCents: number;
  data: T[];
}

/**
 * Raggruppa per anno, dal più recente; dentro l'anno mantiene l'ordine ricevuto.
 * Il totale somma i costi indicati (quelli vuoti contano 0).
 */
export function groupByYear<T extends { date: IsoDate; costCents: number | null }>(records: readonly T[]): YearSection<T>[] {
  const byYear = new Map<string, T[]>();
  for (const record of records) {
    const year = record.date.slice(0, 4);
    const list = byYear.get(year);
    if (list) list.push(record);
    else byYear.set(year, [record]);
  }
  return [...byYear.entries()]
    .sort(([a], [b]) => (a < b ? 1 : -1))
    .map(([year, data]) => ({ year, data, totalCents: data.reduce((sum, r) => sum + (r.costCents ?? 0), 0) }));
}
