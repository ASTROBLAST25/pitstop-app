/**
 * Piano di manutenzione: tipi e controllo del modulo (SPEC.md §5.3 maintenance_plans, §6.2 S6).
 * I calcoli della scadenza sono in schedule.ts.
 */
import { isValidIsoDate, type IsoDate } from './clock';
import { formatDate, formatKm, groupThousands, parseIntegerInput, withArticle } from './format';
import { checkReading, type Reading } from './odometer';
import { plusMonths, type PlanBase } from './schedule';
import { categoryLabel, isServiceCategory, type ServiceCategory } from './service';
import type { ServiceSlot } from './standard-plans';
import { MAX_KM } from './vehicle';

export const MAX_INTERVAL_KM = 500_000;
export const MAX_INTERVAL_MONTHS = 240;

export interface MaintenancePlan {
  id: string;
  vehicleId: string;
  name: string;
  category: ServiceCategory;
  intervalKm: number | null;
  intervalMonths: number | null;
  baselineDate: IsoDate | null;
  baselineKm: number | null;
  active: boolean;
  templateItemKey: string | null;
  /** "Al tagliando" (v1.1, domain/standard-plans.ts). */
  serviceSlot: ServiceSlot;
  /**
   * L'icona scelta per questo lavoro (v1.1, PROGETTO-LAVORI-10-12-2026); null = quella di partenza
   * (theme/accents.ts, planIcon). Il colore invece è del gruppo.
   */
  icon: string | null;
  notes: string | null;
  position: number;
  createdAt: string;
  updatedAt: string;
}

/** Dati del piano pronti per il database. */
export interface PlanInput {
  name: string;
  category: ServiceCategory;
  intervalKm: number | null;
  intervalMonths: number | null;
  baselineDate: IsoDate | null;
  baselineKm: number | null;
  serviceSlot: ServiceSlot;
  notes: string | null;
  /** L'icona del lavoro (null = quella di partenza). Assente = non cambia (updatePlan). */
  icon?: string | null;
}

/** Valori del modulo così come li scrive l'utente. */
export interface PlanDraft {
  name: string;
  category: ServiceCategory | null;
  intervalKmText: string;
  intervalMonthsText: string;
  baselineDate: IsoDate | null;
  baselineKmText: string;
  serviceSlot: ServiceSlot;
  notes: string;
  /** L'icona da salvare (null = quella di partenza). Assente = non cambia. */
  icon?: string | null;
}

export type PlanField = keyof PlanDraft;

export type PlanValidation =
  | { ok: true; value: PlanInput }
  | { ok: false; errors: Partial<Record<PlanField, string>> };

/** La base inserita a mano ("ultima esecuzione"), se c'è. */
export function manualBase(plan: Pick<MaintenancePlan, 'baselineDate' | 'baselineKm'>): PlanBase | null {
  return plan.baselineDate ? { date: plan.baselineDate, km: plan.baselineKm, source: 'manuale' } : null;
}

/** «Ultima volta»: da quale data si conta (pagina del lavoro e del tagliando). */
export function describeBase(base: PlanBase | null): string {
  if (!base) return 'Ultima volta: non indicata.';
  const km = base.km !== null ? ` a ${formatKm(base.km)}` : '';
  return base.source === 'intervento'
    ? `Ultima volta: intervento ${withArticle('del', base.date)}${km}.`
    : `Ultima volta: ${formatDate(base.date)}${km} (inserita a mano).`;
}

function emptyToNull(text: string): string | null {
  const trimmed = text.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/** Testo per il campo "Ultima esecuzione" che non torna con le letture dei km. */
function baselineKmMessage(km: number, kmNow: number, lastDate: IsoDate): string {
  return (
    `${withArticle('Il', lastDate)} risultano ${groupThousands(kmNow)} km: i km dell'ultima volta non possono essere ` +
    `${groupThousands(km)}. Se i km sono aumentati, usa prima «Aggiorna km».`
  );
}

/**
 * Controlla il modulo del piano.
 * - Nome facoltativo: se vuoto si usa il nome della categoria.
 * - Almeno uno tra intervallo in km e in mesi.
 * - Ultima esecuzione facoltativa ("Non lo so" = da completare). Se c'è la data e il piano è a km,
 *   servono anche i km; data non nel futuro; km coerenti con le letture e non oltre i km attuali.
 * @param readings letture dei km del veicolo, per il controllo di coerenza.
 */
export function validatePlanDraft(
  draft: PlanDraft,
  options: { today: IsoDate; readings: readonly Reading[] },
): PlanValidation {
  const errors: Partial<Record<PlanField, string>> = {};

  if (!draft.category || !isServiceCategory(draft.category)) errors.category = 'Scegli il gruppo.';

  const name = draft.name.trim();
  if (name.length > 80) errors.name = 'Al massimo 80 caratteri.';

  let intervalKm: number | null = null;
  if (draft.intervalKmText.trim()) {
    intervalKm = parseIntegerInput(draft.intervalKmText);
    if (intervalKm === null || intervalKm <= 0 || intervalKm > MAX_INTERVAL_KM) {
      errors.intervalKmText = 'Km non validi: scrivi solo numeri, es. 15000.';
    }
  }
  let intervalMonths: number | null = null;
  if (draft.intervalMonthsText.trim()) {
    intervalMonths = parseIntegerInput(draft.intervalMonthsText);
    if (intervalMonths === null || intervalMonths <= 0 || intervalMonths > MAX_INTERVAL_MONTHS) {
      errors.intervalMonthsText = `Mesi non validi (da 1 a ${MAX_INTERVAL_MONTHS}).`;
    }
  }
  if (!draft.intervalKmText.trim() && !draft.intervalMonthsText.trim()) {
    errors.intervalKmText = 'Inserisci ogni quanti km, ogni quanti mesi, o entrambi.';
  }

  const date = draft.baselineDate;
  let baselineKm: number | null = null;
  if (draft.baselineKmText.trim()) {
    baselineKm = parseIntegerInput(draft.baselineKmText);
    if (baselineKm === null || baselineKm > MAX_KM) errors.baselineKmText = 'Km non validi: scrivi solo numeri, es. 182000.';
  }
  if (date !== null) {
    if (!isValidIsoDate(date)) errors.baselineDate = 'Data non valida.';
    else if (date > options.today) errors.baselineDate = 'La data non può essere nel futuro.';
  } else if (baselineKm !== null) {
    errors.baselineDate = "Inserisci anche la data dell'ultima volta.";
  }
  if (date !== null && draft.intervalKmText.trim() && !draft.baselineKmText.trim()) {
    errors.baselineKmText = 'Il lavoro è a km: inserisci anche i km di quel giorno.';
  }

  if (date !== null && baselineKm !== null && !errors.baselineDate && !errors.baselineKmText) {
    const check = checkReading(options.readings, { id: '', date, km: baselineKm }, options.today);
    if (!check.ok) {
      errors.baselineKmText = check.message;
    } else if (options.readings.length > 0) {
      const kmNow = Math.max(...options.readings.map((r) => r.km));
      if (baselineKm > kmNow) {
        const lastDate = options.readings.reduce((d, r) => (r.date > d ? r.date : d), options.readings[0].date);
        errors.baselineKmText = baselineKmMessage(baselineKm, kmNow, lastDate);
      }
    }
  }

  const notes = emptyToNull(draft.notes);
  if (notes !== null && notes.length > 1000) errors.notes = 'Al massimo 1.000 caratteri.';

  if (Object.keys(errors).length > 0) return { ok: false, errors };

  const category = draft.category as ServiceCategory;
  return {
    ok: true,
    value: {
      name: name || categoryLabel(category),
      category,
      intervalKm,
      intervalMonths,
      baselineDate: date,
      // Senza data, i km della base non servono.
      baselineKm: date !== null ? baselineKm : null,
      serviceSlot: draft.serviceSlot,
      notes,
      ...(draft.icon !== undefined ? { icon: draft.icon } : {}),
    },
  };
}

/** Testo dell'intervallo: "ogni 15.000 km o 12 mesi". */
export function describeInterval(plan: Pick<MaintenancePlan, 'intervalKm' | 'intervalMonths'>): string {
  const parts: string[] = [];
  if (plan.intervalKm !== null) parts.push(`${groupThousands(plan.intervalKm)} km`);
  if (plan.intervalMonths !== null) parts.push(plan.intervalMonths === 1 ? '1 mese' : `${plan.intervalMonths} mesi`);
  return `ogni ${parts.join(' o ')}`;
}

/**
 * «Mai fatta dall'immatricolazione» (v1.1, prima «Mai fatta: conta dall'immatricolazione»): il pulsante c'è solo se, contando da quel giorno a
 * 0 km, la manutenzione non sarebbe già scaduta (stessa regola delle Scadenze: data passata o km
 * raggiunti). Su un'auto usata, per esempio a 248.000 km, la farebbe risultare scaduta da subito.
 * Senza l'immatricolazione no; senza un intervallo (ancora da scrivere) non si può dire: sì.
 */
export function canCountFromRegistration(input: {
  registrationDate: IsoDate | null;
  intervalKm: number | null;
  intervalMonths: number | null;
  currentKm: number | null;
  today: IsoDate;
}): boolean {
  const { registrationDate, intervalKm, intervalMonths, currentKm, today } = input;
  if (!registrationDate || registrationDate > today) return false;
  if (intervalKm !== null && currentKm !== null && currentKm >= intervalKm) return false;
  if (intervalMonths !== null && today > plusMonths(registrationDate, intervalMonths)) return false;
  return true;
}
