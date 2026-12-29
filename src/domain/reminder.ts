/**
 * «Ricordamelo di nuovo» nel nuovo intervento (scelta dell'utente del 17/12/2026): per le cose fatte
 * che non hanno ancora una scadenza (Altro lavoro, Batteria, Carrozzeria, i gruppi dell'utente…) si
 * può creare subito una scadenza a km o a tempo, che parte da questo intervento.
 * Le voci che hanno già una scadenza (olio, filtri…) non ne hanno bisogno: ripartono da sole.
 * Tagliando e Gomme restano fuori: il tagliando ha la sua scadenza, le gomme le scadenze del cambio.
 *
 * Solo calcoli: nessun accesso ai dati.
 */
import type { IsoDate } from './clock';
import type { JobList, JobSelection } from './jobs';
import { validatePlanDraft, type PlanInput } from './plan';
import { categoryLabel, MOTOR_JOBS, type MotorJobKey, type ServiceCategory } from './service';

/** Quello che l'utente scrive sotto una voce spuntata. */
export interface ReminderDraft {
  on: boolean;
  monthsText: string;
  kmText: string;
}

export const EMPTY_REMINDER: ReminderDraft = { on: false, monthsText: '', kmText: '' };

/** Una voce spuntata che può avere «Ricordamelo di nuovo». `key`: 'altro' o il gruppo. */
export interface ReminderTarget {
  key: string;
  name: string;
  category: string;
  /** L'icona della scadenza, se non è quella del gruppo (Candele, Cinghia di distribuzione, o scelta per «Altro lavoro»). */
  icon?: string;
}

// Revisione e collaudo del serbatoio hanno già la loro scadenza, che l'intervento chiude (P82).
const EXCLUDED = new Set(['tagliando', 'gomme', 'altro', 'revisione', 'serbatoio_gpl']);

/** Le voci spuntate senza una scadenza: Altro lavoro (con il testo scritto) e i gruppi senza pezzi. */
export function reminderTargets(list: JobList, selection: JobSelection): ReminderTarget[] {
  const targets: ReminderTarget[] = [];
  for (const job of [...list.common, ...list.more]) {
    if (job.kind !== 'category' || EXCLUDED.has(job.category)) continue;
    if (job.children.length > 0 || job.headPlan !== null) continue;
    if (!selection.categories.includes(job.category)) continue;
    targets.push(
      job.group === undefined
        ? { key: job.category, name: job.label, category: job.category }
        : { key: job.category, name: job.label, category: job.group, icon: MOTOR_JOBS[job.category as MotorJobKey].icon },
    );
  }
  if (selection.categories.includes('altro')) {
    targets.push({ key: 'altro', name: selection.altroText.trim(), category: 'altro' });
  }
  return targets;
}

export type ReminderValidation =
  | { ok: true; plans: PlanInput[] }
  | { ok: false; errors: Record<string, string> };

/**
 * Le scadenze da creare per le voci con «Ricordamelo di nuovo» acceso: almeno i mesi o i km.
 * Senza data dell'ultima volta: la data e i km li dà l'intervento, a cui la scadenza si collega.
 */
export function validateReminders(
  targets: readonly ReminderTarget[],
  drafts: Readonly<Record<string, ReminderDraft>>,
  today: IsoDate,
): ReminderValidation {
  const plans: PlanInput[] = [];
  const errors: Record<string, string> = {};
  for (const target of targets) {
    const draft = drafts[target.key];
    if (!draft?.on) continue;
    const result = validatePlanDraft(
      {
        name: target.name || categoryLabel(target.category),
        category: target.category as ServiceCategory,
        intervalKmText: draft.kmText,
        intervalMonthsText: draft.monthsText,
        baselineDate: null,
        baselineKmText: '',
        serviceSlot: 'parte',
        notes: '',
      },
      { today, readings: [] },
    );
    if (result.ok) {
      plans.push(target.icon === undefined ? result.value : { ...result.value, icon: target.icon });
    } else {
      const e = result.errors;
      if (e.intervalKmText?.startsWith('Inserisci')) errors[target.key] = 'Scrivi tra quanti mesi, tra quanti km, o entrambi.';
      else errors[target.key] = e.intervalMonthsText ?? e.intervalKmText ?? e.name ?? e.category ?? 'Controlla i valori.';
    }
  }
  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, plans };
}
