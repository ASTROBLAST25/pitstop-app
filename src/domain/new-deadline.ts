/**
 * «+ Nuova scadenza» (scelte dell'utente del 17/12/2026): una sola lista con i nomi veri, senza
 * gruppi tecnici. Prima quelle con un giorno preciso (assicurazione, bollo, revisione, serbatoio GPL,
 * cambio gomme), poi le manutenzioni proposte per l'auto, poi quelle create a mano dall'utente.
 * Per ogni voce dice se l'auto l'ha già (`existing`): la schermata mostra solo quelle che mancano
 * (scelta dell'utente del 17/12/2026). In fondo (nella schermata) «Altro…».
 *
 * Solo calcoli: nessun accesso ai dati.
 */
import type { IsoDate } from './clock';
import { validateDeadlineDraft, type DeadlineInput } from './deadline';
import type { Reading } from './odometer';
import { describeInterval, validatePlanDraft, type PlanInput } from './plan';
import type { ServiceCategory } from './service';
import type { FuelType } from './vehicle';
import { ADMIN_LABELS, TYRE_TYPES, type AdminType } from './schedule';
import { proposePlans, type ServiceSlot, type VehicleParts } from './standard-plans';

/** Una voce della lista. */
export interface CatalogItem {
  key: string;
  label: string;
  /** Sotto il nome: ogni quanto (solo per quelle da aggiungere). */
  caption: string | null;
  /** Cosa mostrare come icona. */
  icon:
    | { kind: 'admin'; type: AdminType }
    | { kind: 'plan'; category: string; templateItemKey: string | null; icon: string | null };
  /** La scadenza che l'auto ha già (si apre toccandola), o null se è da aggiungere. */
  existing: { kind: 'deadline' | 'plan'; id: string } | null;
  /** Cosa si apre per aggiungerla. */
  add: { kind: 'deadline'; tipo: AdminType | 'cambio_gomme' } | { kind: 'plan'; consigliata: string } | null;
}

export interface CatalogDeadline {
  id: string;
  type: AdminType;
  title: string | null;
}

export interface CatalogPlan {
  id: string;
  name: string;
  category: string;
  templateItemKey: string | null;
  serviceSlot: ServiceSlot;
  intervalKm: number | null;
  intervalMonths: number | null;
  icon?: string | null;
}

const DATED_CAPTIONS: Record<'assicurazione' | 'bollo' | 'revisione' | 'serbatoio_gpl', string> = {
  assicurazione: 'Ogni anno, o a rate',
  bollo: 'Ogni anno',
  revisione: 'Ogni 2 anni',
  serbatoio_gpl: 'Dura 10 anni',
};

/** Le vecchie voci della Fiat ("punterie") valgono come le nuove ("valvole"). */
const SAME_AS: Record<string, string> = { punterie: 'valvole' };

export function newDeadlineCatalog(input: {
  fuel: FuelType;
  parts: VehicleParts;
  openDeadlines: readonly CatalogDeadline[];
  plans: readonly CatalogPlan[];
}): CatalogItem[] {
  const items: CatalogItem[] = [];
  const openOf = (type: AdminType) => input.openDeadlines.find((d) => d.type === type) ?? null;

  const dated: ('assicurazione' | 'bollo' | 'revisione' | 'serbatoio_gpl')[] = ['assicurazione', 'bollo', 'revisione'];
  if (input.fuel === 'benzina_gpl') dated.push('serbatoio_gpl');
  for (const type of dated) {
    const open = openOf(type);
    items.push({
      key: type,
      label: ADMIN_LABELS[type],
      caption: open ? null : DATED_CAPTIONS[type],
      icon: { kind: 'admin', type },
      existing: open ? { kind: 'deadline', id: open.id } : null,
      add: open ? null : { kind: 'deadline', tipo: type },
    });
  }
  // Cambio gomme: «già presente» solo quando ci sono tutte e due (invernali ed estive).
  const tyres = TYRE_TYPES.map(openOf);
  const firstTyre = tyres.find((d) => d !== null) ?? null;
  const allTyres = tyres.every((d) => d !== null);
  items.push({
    key: 'cambio_gomme',
    label: 'Cambio gomme',
    caption: allTyres ? null : 'Invernali ed estive',
    icon: { kind: 'admin', type: 'gomme_invernali' },
    existing: allTyres && firstTyre ? { kind: 'deadline', id: firstTyre.id } : null,
    add: allTyres ? null : { kind: 'deadline', tipo: 'cambio_gomme' },
  });

  // Le manutenzioni proposte per questa auto, già presenti o no.
  const used = new Set<string>();
  const tagliando = input.plans.find((p) => p.serviceSlot === 'tagliando') ?? null;
  for (const standard of proposePlans(input.fuel, input.parts)) {
    const have =
      standard.slot === 'tagliando'
        ? tagliando
        : (input.plans.find((p) => p.templateItemKey !== null && (SAME_AS[p.templateItemKey] ?? p.templateItemKey) === standard.key) ?? null);
    if (have) used.add(have.id);
    items.push({
      key: `piano-${standard.key}`,
      label: have ? have.name : standard.name,
      caption: have ? null : describeInterval(standard),
      icon: { kind: 'plan', category: standard.category, templateItemKey: standard.key, icon: have?.icon ?? null },
      existing: have ? { kind: 'plan', id: have.id } : null,
      add: have ? null : { kind: 'plan', consigliata: standard.key },
    });
  }

  // Quelle create a mano (o di voci non più proposte): già presenti.
  for (const plan of input.plans) {
    if (used.has(plan.id)) continue;
    items.push({
      key: `mio-${plan.id}`,
      label: plan.name,
      caption: null,
      icon: { kind: 'plan', category: plan.category, templateItemKey: plan.templateItemKey, icon: plan.icon ?? null },
      existing: { kind: 'plan', id: plan.id },
      add: null,
    });
  }
  for (const d of input.openDeadlines) {
    if (d.type !== 'altro') continue;
    items.push({
      key: `altro-${d.id}`,
      label: d.title ?? ADMIN_LABELS.altro,
      caption: null,
      icon: { kind: 'admin', type: 'altro' },
      existing: { kind: 'deadline', id: d.id },
      add: null,
    });
  }
  return items;
}

/* ---------- «Altro…»: nome + quando ---------- */

/** «Quando te la ricordo?»: un giorno preciso (scadenza con la data) o ogni tot mesi o km. */
export type OtherWhen = 'giorno' | 'ripete';

export interface OtherDraft {
  name: string;
  when: OtherWhen | null;
  /** Un giorno preciso. */
  date: IsoDate | null;
  repeatMonthsText: string;
  /** Ogni tot mesi o km. */
  intervalMonthsText: string;
  intervalKmText: string;
  lastDate: IsoDate | null;
  lastKmText: string;
  /** Il gruppo del lavoro (solo «ogni tot mesi o km»). */
  category: ServiceCategory;
}

export const EMPTY_OTHER: OtherDraft = {
  name: '',
  when: null,
  date: null,
  repeatMonthsText: '',
  intervalMonthsText: '',
  intervalKmText: '',
  lastDate: null,
  lastKmText: '',
  category: 'altro',
};

export type OtherField = keyof OtherDraft;

export type OtherValidation =
  | { ok: true; kind: 'deadline'; value: DeadlineInput }
  | { ok: true; kind: 'plan'; value: PlanInput }
  | { ok: false; errors: Partial<Record<OtherField, string>> };

/**
 * Controlla «Altro…». Un giorno preciso diventa una scadenza «Altro» con il suo titolo (data
 * facoltativa: senza resta «da completare»); ogni tot mesi o km diventa una scadenza a km o a tempo,
 * nel gruppo scelto (in partenza Altro), con l'ultima volta facoltativa.
 */
export function validateOtherDraft(
  draft: OtherDraft,
  options: { today: IsoDate; readings: readonly Reading[] },
): OtherValidation {
  const errors: Partial<Record<OtherField, string>> = {};
  const name = draft.name.trim();
  if (!name) errors.name = 'Scrivi cosa vuoi ricordare.';
  if (!draft.when) errors.when = 'Scegli quando te la ricordo.';

  if (draft.when === 'giorno') {
    const result = validateDeadlineDraft(
      { type: 'altro', title: name, date: draft.date, recurrenceText: draft.repeatMonthsText, notes: '' },
      { today: options.today },
    );
    if (!result.ok) {
      if (result.errors.title && !errors.name) errors.name = result.errors.title;
      if (result.errors.date) errors.date = result.errors.date;
      if (result.errors.recurrenceText) errors.repeatMonthsText = result.errors.recurrenceText;
    }
    if (Object.keys(errors).length > 0 || !result.ok) return { ok: false, errors };
    return { ok: true, kind: 'deadline', value: result.value };
  }

  if (draft.when === 'ripete') {
    const result = validatePlanDraft(
      {
        name,
        category: draft.category,
        intervalKmText: draft.intervalKmText,
        intervalMonthsText: draft.intervalMonthsText,
        baselineDate: draft.lastDate,
        baselineKmText: draft.lastKmText,
        serviceSlot: 'parte',
        notes: '',
      },
      options,
    );
    if (!result.ok) {
      const e = result.errors;
      if (e.name && !errors.name) errors.name = e.name;
      if (e.intervalKmText?.startsWith('Inserisci')) errors.intervalMonthsText = 'Scrivi ogni quanti mesi, ogni quanti km, o entrambi.';
      else if (e.intervalKmText) errors.intervalKmText = e.intervalKmText;
      if (e.intervalMonthsText) errors.intervalMonthsText = e.intervalMonthsText;
      if (e.baselineDate) errors.lastDate = e.baselineDate;
      if (e.baselineKmText) errors.lastKmText = e.baselineKmText.replace('Il lavoro è a km', 'Si ripete a km');
    }
    if (Object.keys(errors).length > 0 || !result.ok) return { ok: false, errors };
    return { ok: true, kind: 'plan', value: result.value };
  }

  return { ok: false, errors };
}
