/**
 * Modelli di veicolo con piani di manutenzione precompilati (SPEC.md §5.5).
 *
 * Fonte: "Piano di Manutenzione Programmata (versioni benzina)" del manuale Fiat Punto 2012
 * (tipo 199, stesso motore 1.4 8V GPL). Valori INDICATIVI per uso normale: vanno confrontati
 * con il libretto o con l'officina, e restano modificabili nell'app.
 *
 * Il modello precompila marca, modello e alimentazione e, alla creazione del veicolo,
 * crea i piani e le scadenze qui sotto (db/vehicles.ts, createVehicle).
 */
import type { FuelType } from './vehicle';

export interface TemplatePlan {
  key: string;
  name: string;
  category: string;
  intervalKm: number | null;
  intervalMonths: number | null;
  note: string | null;
}

export interface TemplateDeadline {
  type: 'assicurazione' | 'bollo' | 'revisione' | 'serbatoio_gpl';
  recurrenceMonths: number;
}

export interface VehicleTemplate {
  key: string;
  label: string;
  vehicle: { make: string; model: string; fuelType: FuelType };
  plans: TemplatePlan[];
  deadlines: TemplateDeadline[];
  source: string;
}

export const FIAT_GRANDE_PUNTO_GPL: VehicleTemplate = {
  key: 'fiat-grande-punto-14-8v-gpl',
  label: 'Fiat Grande Punto 1.4 8V GPL',
  vehicle: { make: 'Fiat', model: 'Grande Punto 1.4 8V GPL', fuelType: 'benzina_gpl' },
  source:
    'Manuale Fiat Punto 2012 (tipo 199, motore 1.4 8V GPL), Piano di Manutenzione Programmata. Valori indicativi.',
  plans: [
    {
      key: 'tagliando',
      name: 'Tagliando: controlli generali e impianto GPL',
      category: 'tagliando',
      intervalKm: 15_000,
      intervalMonths: 12,
      note: 'Comprende tubazioni, raccordi e fissaggio del serbatoio GPL e diagnosi. Dopo 120.000 km o 8 anni il ciclo del manuale ricomincia.',
    },
    {
      key: 'olio',
      name: 'Olio motore e filtro olio',
      category: 'olio_filtri',
      intervalKm: 30_000,
      intervalMonths: 24,
      note: 'Uso prevalentemente urbano o meno di 10.000 km/anno: ogni 12 mesi.',
    },
    { key: 'candele', name: 'Candele di accensione', category: 'candele', intervalKm: 30_000, intervalMonths: 24, note: null },
    {
      key: 'filtro-aria',
      name: 'Filtro aria',
      category: 'olio_filtri',
      intervalKm: 30_000,
      intervalMonths: 24,
      note: 'Zone polverose: ogni 15.000 km.',
    },
    {
      key: 'filtro-abitacolo',
      name: 'Filtro abitacolo',
      category: 'olio_filtri',
      intervalKm: 30_000,
      intervalMonths: 24,
      note: 'Zone polverose: ogni 15.000 km.',
    },
    {
      key: 'filtro-gpl',
      name: 'Filtro GPL',
      category: 'impianto_gpl',
      intervalKm: 30_000,
      intervalMonths: 24,
      note: "Valore da confermare col libretto. Chiedere all'officina anche del filtro interno al regolatore di pressione GPL.",
    },
    {
      key: 'punterie',
      name: 'Controllo gioco punterie (versioni GPL)',
      category: 'tagliando',
      intervalKm: 30_000,
      intervalMonths: 24,
      note: 'Aggiunto dal manuale, da verificare.',
    },
    { key: 'liquido-freni', name: 'Liquido freni', category: 'freni', intervalKm: null, intervalMonths: 24, note: null },
    {
      key: 'distribuzione',
      name: 'Cinghia distribuzione e cinghia servizi',
      category: 'distribuzione',
      intervalKm: 120_000,
      intervalMonths: 72,
      note: 'Uso gravoso o zone polverose (climi freddi, uso cittadino, lunghe soste al minimo): 60.000 km o 48 mesi.',
    },
  ],
  deadlines: [
    { type: 'assicurazione', recurrenceMonths: 12 },
    { type: 'bollo', recurrenceMonths: 12 },
    { type: 'revisione', recurrenceMonths: 24 },
    { type: 'serbatoio_gpl', recurrenceMonths: 120 },
  ],
};

export const VEHICLE_TEMPLATES: readonly VehicleTemplate[] = [FIAT_GRANDE_PUNTO_GPL];

export function findTemplate(key: string | null): VehicleTemplate | null {
  return VEHICLE_TEMPLATES.find((t) => t.key === key) ?? null;
}
