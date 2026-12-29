/**
 * Interventi: categorie, validazione del modulo, suggerimenti delle officine,
 * raggruppamento per anno (SPEC.md §4.1 fase 2, §5.3 tabelle service_records e attachments).
 *
 * Le categorie servono anche a proporre i piani della stessa categoria ("Piani eseguiti").
 *
 * Categorie dell'utente (v1.1, SPEC.md §5.3 tabella custom_categories, P36): si aggiungono a quelle
 * già pronte. La chiave è l'id della riga, che comincia con "c_". Delle categorie pronte l'utente
 * può cambiare icona e colore e toglierle dai moduli, non il nome (tabella builtin_categories,
 * P38). L'elenco sta in memoria (setCategoryData, chiamata da app-state a ogni refresh) perché
 * nome, icona e colore servono in tanti punti senza accesso al database. Una chiave sconosciuta (categoria eliminata, o di una
 * versione futura) si mostra come "Altro".
 */
import type { IconName } from '@/components/ui';
import { isAccentName, type AccentName } from '@/theme/colors';

import { isValidIsoDate, type IsoDate } from './clock';
import { parseEuroInput, parseIntegerInput } from './format';
import { MAX_KM } from './vehicle';

export type BuiltInCategory =
  | 'tagliando'
  | 'olio_filtri'
  | 'gomme'
  | 'freni'
  | 'batteria'
  | 'impianto_gpl'
  | 'impianto_diesel'
  | 'carrozzeria'
  | 'clima_abitacolo'
  | 'altro';

/** Chiave di una categoria dell'utente: l'id della sua riga. */
export type CustomCategoryKey = `c_${string}`;

export type ServiceCategory = BuiltInCategory | CustomCategoryKey;

export interface CategoryInfo {
  key: ServiceCategory;
  label: string;
  icon: IconName;
  /** Uno dei 9 colori degli ambiti; null = grigio. */
  accent: AccentName | null;
  /** true per le categorie aggiunte dall'utente. */
  custom: boolean;
  /**
   * true se l'icona del gruppo l'ha scelta l'utente (categoria sua, o pronta con l'icona cambiata
   * prima della v1.1). Non vale più per i lavori: ognuno ha la sua (theme/accents.ts, planIcon).
   */
  iconChosen: boolean;
  /**
   * Sempre false dalla v1.1 («Gruppi», PROGETTO-LAVORI-10-12-2026): gli interruttori per
   * togliere un gruppo dai moduli non ci sono più. La colonna resta nel database.
   */
  hidden: boolean;
}

/** Le categorie già pronte, con icona e colore di partenza (l'utente li può cambiare, v1.1). */
export const SERVICE_CATEGORIES: readonly { key: BuiltInCategory; label: string; icon: IconName; accent: AccentName | null }[] = [
  { key: 'tagliando', label: 'Tagliando', icon: 'build', accent: 'blue' },
  // v1.5 (P73): «Olio e filtri» si chiama «Motore» (stessa chiave, i dati non cambiano). Dal 26/12/2026
  // comprende anche candele, candelette e cinghia: i gruppi «Candele» e «Distribuzione e cinghie» non ci
  // sono più (migrazione 16).
  { key: 'olio_filtri', label: 'Motore', icon: 'engine', accent: 'brown' },
  { key: 'gomme', label: 'Gomme', icon: 'tire_repair', accent: 'slate' },
  { key: 'freni', label: 'Freni', icon: 'brake_disc', accent: 'pink' },
  { key: 'batteria', label: 'Batteria', icon: 'car_battery', accent: 'olive' },
  { key: 'impianto_gpl', label: 'Impianto GPL', icon: 'propane_tank', accent: 'sky' },
  { key: 'impianto_diesel', label: 'Impianto diesel', icon: 'local_gas_station', accent: 'slate' },
  { key: 'carrozzeria', label: 'Carrozzeria e vetri', icon: 'car_repair', accent: 'teal' },
  // v1.5 (P73): il filtro abitacolo (e in futuro la ricarica del clima).
  { key: 'clima_abitacolo', label: 'Clima e abitacolo', icon: 'ac_unit', accent: 'sky' },
  { key: 'altro', label: 'Altro', icon: 'more_horiz', accent: null },
];

/** Massimo di foto per intervento (SPEC.md §12, P12). */
export const MAX_PHOTOS = 10;
/** Importo massimo accettato: 100.000 €, per intercettare errori di battitura. */
export const MAX_COST_CENTS = 10_000_000;

const DEFAULTS: readonly CategoryInfo[] = SERVICE_CATEGORIES.map((c) => ({ ...c, custom: false, iconChosen: false, hidden: false }));

/** Prefisso delle chiavi delle categorie dell'utente. */
export const CUSTOM_CATEGORY_PREFIX = 'c_';

export function isCustomCategoryKey(key: string): key is CustomCategoryKey {
  return key.startsWith(CUSTOM_CATEGORY_PREFIX);
}

export function isBuiltInCategory(key: string): key is BuiltInCategory {
  return SERVICE_CATEGORIES.some((c) => c.key === key);
}

/** Icona e colore di partenza di una categoria pronta (per "Ripristina com'era"). */
export function builtInDefaults(key: BuiltInCategory): { icon: IconName; accent: AccentName | null } {
  const found = SERVICE_CATEGORIES.find((c) => c.key === key) ?? SERVICE_CATEGORIES[SERVICE_CATEGORIES.length - 1];
  return { icon: found.icon, accent: found.accent };
}

/** Una categoria dell'utente come sta nel database. */
export interface StoredCustomCategory {
  id: string;
  name: string;
  icon: string;
  color: string | null;
}

/** Quello che l'utente ha cambiato di una categoria pronta (NULL = com'era). */
export interface StoredBuiltInCategory {
  key: string;
  icon: string | null;
  color: string | null;
  hidden: boolean;
}

export interface CategoryData {
  custom: readonly StoredCustomCategory[];
  builtIn: readonly StoredBuiltInCategory[];
}

/**
 * Le categorie come le vedono schermate e widget: quelle pronte con le modifiche dell'utente,
 * poi le sue in ordine di nome. Icone e colori sconosciuti (per esempio da un backup di una
 * versione futura) valgono come quelli di partenza: l'etichetta e il grigio per le categorie
 * dell'utente, quelli originali per le pronte. "Altro" non si nasconde mai.
 */
export function resolveCategories(
  data: CategoryData,
  knownIcon: (icon: string) => icon is IconName,
): { builtIn: CategoryInfo[]; custom: CategoryInfo[] } {
  const builtIn = DEFAULTS.map((c) => {
    const pref = data.builtIn.find((p) => p.key === c.key);
    if (!pref) return c;
    const icon = pref.icon !== null && knownIcon(pref.icon) ? pref.icon : null;
    return {
      ...c,
      icon: icon ?? c.icon,
      accent: isAccentName(pref.color) ? pref.color : c.accent,
      iconChosen: icon !== null && icon !== c.icon,
      // Gli interruttori non ci sono più: anche un gruppo nascosto prima della v1.1 torna visibile.
      hidden: false,
    };
  });
  const custom = data.custom
    .filter((c) => isCustomCategoryKey(c.id))
    .map(
      (c): CategoryInfo => ({
        key: c.id as CustomCategoryKey,
        label: c.name,
        icon: knownIcon(c.icon) ? c.icon : 'label',
        accent: isAccentName(c.color) ? c.color : null,
        custom: true,
        iconChosen: true,
        hidden: false,
      }),
    )
    .sort((a, b) => a.label.localeCompare(b.label, 'it', { sensitivity: 'base' }));
  return { builtIn, custom };
}

let builtInCategories: readonly CategoryInfo[] = DEFAULTS;
let customCategories: readonly CategoryInfo[] = [];

/**
 * Aggiorna l'elenco in memoria delle categorie (dal database): quelle dell'utente e le modifiche
 * a quelle pronte. La chiama app-state a ogni refresh.
 */
export function setCategoryData(data: CategoryData, knownIcon: (icon: string) => icon is IconName): void {
  const resolved = resolveCategories(data, knownIcon);
  builtInCategories = resolved.builtIn;
  customCategories = resolved.custom;
}

const other = () => builtInCategories[builtInCategories.length - 1];

/**
 * Tutte le categorie, anche quelle nascoste: quelle già pronte, poi quelle dell'utente, "Altro"
 * per ultima. Per le scelte dei moduli usa `visibleCategories`.
 */
export function allCategories(): readonly CategoryInfo[] {
  return [...builtInCategories.slice(0, -1), ...customCategories, other()];
}

/**
 * Categorie pronte che servono solo ad alcune alimentazioni (v1.1): l'impianto GPL solo con il GPL,
 * l'impianto diesel solo nel diesel. Con "altro" (metano, elettrico) si vedono tutte.
 */
const FUEL_ONLY: Partial<Record<BuiltInCategory, readonly string[]>> = {
  impianto_gpl: ['benzina_gpl', 'altro'],
  impianto_diesel: ['diesel', 'altro'],
};

export function categoryFitsFuel(key: string, fuel: string | null): boolean {
  const only = FUEL_ONLY[key as BuiltInCategory];
  return !only || fuel === null || only.includes(fuel);
}

/**
 * Le scelte di un modulo: senza le categorie nascoste e senza quelle che non servono
 * all'alimentazione dell'auto, tranne quella già scelta (un intervento vecchio con una categoria
 * nascosta la mostra ancora).
 */
export function visibleCategories(
  categories: readonly CategoryInfo[],
  current: string | null = null,
  fuel: string | null = null,
): CategoryInfo[] {
  return categories.filter((c) => c.key === current || (!c.hidden && categoryFitsFuel(c.key, fuel)));
}

/**
 * Lavori che chiudono una scadenza (21/12/2026, P82): «Revisione» e «Collaudo serbatoio GPL» tra gli
 * altri lavori dell'intervento. Non sono gruppi da scegliere (non stanno nelle scelte dei moduli né in
 * «Gruppi»): sono solo la categoria degli interventi che li registrano, con il colore della loro
 * scadenza. Come nei Costi (domain/costs.ts), la revisione sta in «Revisione» e il collaudo in
 * «Impianto GPL» (nome del gruppo dal 22/12/2026, P86; prima «Serbatoio GPL»).
 */
export type DeadlineJobCategory = 'revisione' | 'serbatoio_gpl';

const DEADLINE_JOB_INFO: Record<DeadlineJobCategory, CategoryInfo> = {
  revisione: {
    key: 'revisione' as ServiceCategory,
    label: 'Revisione',
    icon: 'fact_check',
    accent: 'purple',
    custom: false,
    iconChosen: false,
    hidden: false,
  },
  serbatoio_gpl: {
    key: 'serbatoio_gpl' as ServiceCategory,
    label: 'Impianto GPL',
    icon: 'propane_tank',
    accent: 'sky',
    custom: false,
    iconChosen: false,
    hidden: false,
  },
};

/** Il nome del lavoro nell'elenco «Cosa hai fatto?» e nel titolo dell'intervento. */
export const DEADLINE_JOB_LABELS: Record<DeadlineJobCategory, string> = {
  revisione: 'Revisione',
  serbatoio_gpl: 'Collaudo serbatoio GPL',
};

export function isDeadlineJobCategory(key: string): key is DeadlineJobCategory {
  return key === 'revisione' || key === 'serbatoio_gpl';
}

/**
 * Lavori del gruppo «Motore» che si spuntano anche se l'auto non ha la loro scadenza (26/12/2026). Prima
 * erano gruppi a sé; ora sono solo voci di «Cosa hai fatto?», e l'intervento va in «Motore». La chiave è
 * quella della voce consigliata (domain/standard-plans.ts), che dà anche l'icona.
 */
export const MOTOR_CATEGORY = 'olio_filtri' satisfies BuiltInCategory;

export type MotorJobKey = 'candele' | 'distribuzione';

export const MOTOR_JOBS: Record<MotorJobKey, { label: string; icon: IconName }> = {
  candele: { label: 'Candele', icon: 'spark_plug' },
  distribuzione: { label: 'Cinghia di distribuzione', icon: 'timing_belt' },
};

/** Quelle che servono all'auto: niente candele nel diesel, niente cinghia con la catena. */
export function motorJobsFor(fuel: string | null, timingDrive: 'cinghia' | 'catena' | null): MotorJobKey[] {
  const keys: MotorJobKey[] = [];
  if (fuel !== 'diesel') keys.push('candele');
  if (timingDrive !== 'catena') keys.push('distribuzione');
  return keys;
}

/** Nome, icona e colore di una categoria; una chiave sconosciuta vale "Altro". Nelle schermate usa `useCategoryInfo`. */
export function categoryInfo(key: string): CategoryInfo {
  return (
    builtInCategories.find((c) => c.key === key) ??
    customCategories.find((c) => c.key === key) ??
    (isDeadlineJobCategory(key) ? DEADLINE_JOB_INFO[key] : undefined) ??
    other()
  );
}

export function categoryLabel(key: string): string {
  return categoryInfo(key).label;
}

export function categoryIcon(key: string): IconName {
  return categoryInfo(key).icon;
}

/** true per una categoria che esiste: già pronta o dell'utente. */
export function isServiceCategory(value: string): value is ServiceCategory {
  return isBuiltInCategory(value) || customCategories.some((c) => c.key === value);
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
  /** L'icona scelta con «Altro lavoro» (P122); null = quella del gruppo. */
  icon: string | null;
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
  /** L'icona scelta (null = quella del gruppo). Assente = non cambia (saveServiceRecord). */
  icon?: string | null;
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

  if (!draft.category) errors.category = 'Scegli il gruppo.';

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
