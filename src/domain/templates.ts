/**
 * Modelli di veicolo con piani di manutenzione precompilati (SPEC.md §5.5 e §5.6).
 *
 * Valori INDICATIVI per uso normale, presi dai manuali del costruttore (fonti in `source` e nella
 * SPEC): vanno confrontati con il libretto o con l'officina, e restano modificabili nell'app.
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
  /** Nome breve proposto per il veicolo ("Grande Punto", "Rio"). */
  shortName: string;
  vehicle: { make: string; model: string; fuelType: FuelType };
  plans: TemplatePlan[];
  deadlines: TemplateDeadline[];
  source: string;
}

export const FIAT_GRANDE_PUNTO_GPL: VehicleTemplate = {
  key: 'fiat-grande-punto-14-8v-gpl',
  label: 'Fiat Grande Punto 1.4 8V GPL',
  shortName: 'Grande Punto',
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

/**
 * Kia Rio IV (YB, dal 2017) 1.2 Eco GPL: motore Kappa 1.2 MPI a benzina con impianto GPL BRC montato di serie.
 * Fonti: tabella "Tempistica degli intervalli di manutenzione raccomandati" di Kia Italia (YB Nuova Rio 2017~,
 * 1.2 GSL: 12 mesi / 15.000 km) e "Programma di manutenzione normale, Europa" del manuale d'uso Rio YB.
 * Il manuale Kia non copre l'impianto GPL: l'intervallo del filtro GPL viene dall'uso comune (da confermare).
 * La distribuzione del motore Kappa 1.2 (G4LA) è a catena (fonte: AutoHints, scheda del motore G4LA):
 * il manuale non ne prevede la sostituzione, quindi non c'è un piano.
 */
export const KIA_RIO_IV_GPL: VehicleTemplate = {
  key: 'kia-rio-iv-12-eco-gpl',
  label: 'Kia Rio IV 1.2 Eco GPL (dal 2017)',
  shortName: 'Rio',
  vehicle: { make: 'Kia', model: 'Rio 1.2 Eco GPL', fuelType: 'benzina_gpl' },
  source:
    "Kia Italia, tempistica degli intervalli di manutenzione (Rio YB 2017, 1.2 benzina) e manuale d'uso Rio YB, programma di manutenzione per l'Europa. Impianto GPL: uso comune. Valori indicativi.",
  plans: [
    {
      key: 'tagliando',
      name: 'Tagliando: controlli generali e impianto GPL',
      category: 'tagliando',
      intervalKm: 15_000,
      intervalMonths: 12,
      note: 'Il manuale non fissa un intervallo per il gioco valvole: se il motore diventa rumoroso fallo controllare (con il GPL le valvole lavorano di più).',
    },
    {
      key: 'olio',
      name: 'Olio motore e filtro olio',
      category: 'olio_filtri',
      intervalKm: 15_000,
      intervalMonths: 12,
      note: 'Uso gravoso (tragitti brevi, traffico intenso, strade polverose, molto minimo): ogni 7.500 km o 6 mesi.',
    },
    {
      key: 'filtro-gpl',
      name: 'Filtro GPL',
      category: 'impianto_gpl',
      intervalKm: 15_000,
      intervalMonths: 12,
      note: "Il manuale Kia non lo indica: di solito si cambia a ogni tagliando. Confermalo col libretto dell'impianto o con l'officina.",
    },
    {
      key: 'filtro-abitacolo',
      name: 'Filtro abitacolo',
      category: 'olio_filtri',
      intervalKm: 30_000,
      intervalMonths: 24,
      note: 'Strade polverose o molto traffico: più spesso.',
    },
    {
      key: 'filtro-aria',
      name: 'Filtro aria',
      category: 'olio_filtri',
      intervalKm: 60_000,
      intervalMonths: 48,
      note: 'Controllo a metà intervallo (30.000 km o 24 mesi). Strade polverose: più spesso.',
    },
    {
      key: 'liquido-freni',
      name: 'Liquido freni',
      category: 'freni',
      intervalKm: 30_000,
      intervalMonths: 24,
      note: null,
    },
    {
      key: 'cinghia-servizi',
      name: 'Controllo cinghia servizi',
      category: 'distribuzione',
      intervalKm: 30_000,
      intervalMonths: 24,
      note: 'Il manuale prevede il primo controllo a 90.000 km o 72 mesi, poi ogni 30.000 km o 24 mesi.',
    },
    {
      key: 'candele',
      name: 'Candele di accensione',
      category: 'candele',
      intervalKm: 150_000,
      intervalMonths: null,
      note: "Valore del manuale per la benzina. Con il GPL le candele si consumano prima: chiedi all'officina se anticipare il cambio.",
    },
    {
      key: 'liquido-refrigerante',
      name: 'Liquido refrigerante',
      category: 'altro',
      intervalKm: 210_000,
      intervalMonths: 120,
      note: 'Primo cambio a 210.000 km o 10 anni; dopo, ogni 30.000 km o 24 mesi: quando lo fai, modifica il piano.',
    },
  ],
  deadlines: [
    { type: 'assicurazione', recurrenceMonths: 12 },
    { type: 'bollo', recurrenceMonths: 12 },
    { type: 'revisione', recurrenceMonths: 24 },
    { type: 'serbatoio_gpl', recurrenceMonths: 120 },
  ],
};

export const VEHICLE_TEMPLATES: readonly VehicleTemplate[] = [FIAT_GRANDE_PUNTO_GPL, KIA_RIO_IV_GPL];

const DEADLINE_NAMES: Record<TemplateDeadline['type'], string> = {
  assicurazione: 'assicurazione',
  bollo: 'bollo',
  revisione: 'revisione',
  serbatoio_gpl: 'serbatoio GPL',
};

/** Spiegazione sotto la scelta del modello, nel modulo del nuovo veicolo. */
export function describeTemplate(template: VehicleTemplate | null): string {
  if (!template) return 'Con un modello, marca, modello e piani di manutenzione sono già pronti.';
  const names = template.deadlines.map((d) => DEADLINE_NAMES[d.type]);
  const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} e ${names[names.length - 1]}` : names.join('');
  return (
    `Compila marca, modello e alimentazione e crea ${template.plans.length} piani di manutenzione e le scadenze di ${list}. ` +
    "Dopo ti chiedo quando sono stati fatti l'ultima volta. Valori indicativi: confrontali col libretto."
  );
}

export function findTemplate(key: string | null): VehicleTemplate | null {
  return VEHICLE_TEMPLATES.find((t) => t.key === key) ?? null;
}
