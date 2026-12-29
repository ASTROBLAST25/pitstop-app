/**
 * Scadenze amministrative: tipi e controllo dei moduli (SPEC.md §5.3 admin_deadlines, §6.2 S7, §7.4).
 * Le date proposte (revisione, prossima scadenza) sono calcolate in schedule.ts.
 */
import { isValidIsoDate, type IsoDate } from './clock';
import { parseEuroInput, parseIntegerInput } from './format';
import {
  ADMIN_DEFAULT_RECURRENCE,
  ADMIN_LABELS,
  ADMIN_TYPES,
  adminFeminine,
  gplTankDue,
  isTyreType,
  MAX_RECURRENCE_MONTHS,
  type AdminType,
  type TyreType,
} from './schedule';
import { MAX_COST_CENTS } from './service';
import { MAX_KM, type FuelType } from './vehicle';

export type DeadlineStatus = 'aperta' | 'fatta';

export interface AdminDeadline {
  id: string;
  vehicleId: string;
  type: AdminType;
  title: string | null;
  dueDate: IsoDate | null;
  recurrenceMonths: number | null;
  isEstimated: boolean;
  status: DeadlineStatus;
  doneDate: IsoDate | null;
  amountCents: number | null;
  previousId: string | null;
  notes: string | null;
  /** L'icona scelta (solo «Altro», P122); null = il calendario. */
  icon: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Dati della scadenza pronti per il database. */
export interface DeadlineInput {
  type: AdminType;
  title: string | null;
  dueDate: IsoDate | null;
  recurrenceMonths: number | null;
  isEstimated: boolean;
  notes: string | null;
  /** L'icona scelta (null = quella di partenza). Assente = non cambia (updateDeadline). */
  icon?: string | null;
}

/** Nome da mostrare: il titolo per "altro", altrimenti il tipo. */
export function deadlineTitle(d: Pick<AdminDeadline, 'type' | 'title'>): string {
  return d.type === 'altro' ? (d.title ?? ADMIN_LABELS.altro) : ADMIN_LABELS[d.type];
}

/**
 * Verbo per il pulsante e lo storico: assicurazione e bollo si pagano, le gomme si montano, il resto
 * si fa. Al maschile per bollo e serbatoio GPL ("Segna come pagato").
 */
export function doneVerb(type: AdminType): { action: string; past: string } {
  if (isTyreType(type)) return { action: 'Segna come montate', past: 'Montate' };
  const f = adminFeminine(type);
  if (type === 'assicurazione' || type === 'bollo') return f ? { action: 'Segna come pagata', past: 'Pagata' } : { action: 'Segna come pagato', past: 'Pagato' };
  return f ? { action: 'Segna come fatta', past: 'Fatta' } : { action: 'Segna come fatto', past: 'Fatto' };
}

/**
 * Tipi che il modulo «+ Scadenza» propone (gomme escluse: hanno la voce «Cambio gomme»).
 * Mancano quelli che hanno già una scadenza aperta («altro» si può ripetere) e il serbatoio GPL
 * se l'auto non è a benzina + GPL.
 */
export function newDeadlineTypes(openTypes: readonly AdminType[], fuel: FuelType): AdminType[] {
  return ADMIN_TYPES.filter(
    (t) =>
      !isTyreType(t) &&
      (t === 'altro' || !openTypes.includes(t)) &&
      (t !== 'serbatoio_gpl' || fuel === 'benzina_gpl'),
  );
}

/** La ricorrenza si può cambiare solo per l'assicurazione (es. 6 mesi) e per "altro". */
export function recurrenceEditable(type: AdminType): boolean {
  return type === 'assicurazione' || type === 'altro';
}

/** Valori del modulo così come li scrive l'utente. */
export interface DeadlineDraft {
  type: AdminType | null;
  title: string;
  /** Data di scadenza; per il serbatoio GPL è la data di installazione o collaudo. */
  date: IsoDate | null;
  recurrenceText: string;
  notes: string;
}

export type DeadlineField = keyof DeadlineDraft;

export type DeadlineValidation =
  | { ok: true; value: DeadlineInput }
  | { ok: false; errors: Partial<Record<DeadlineField, string>> };

function emptyToNull(text: string): string | null {
  const trimmed = text.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Controlla il modulo della scadenza. La data è facoltativa (vuota = "da completare").
 * Una data salvata dal modulo è confermata dall'utente: non è più "stimata".
 */
export function validateDeadlineDraft(draft: DeadlineDraft, options: { today: IsoDate }): DeadlineValidation {
  const errors: Partial<Record<DeadlineField, string>> = {};

  if (!draft.type) errors.type = 'Scegli il tipo di scadenza.';
  const type = draft.type ?? 'altro';

  const title = draft.title.trim();
  if (type === 'altro' && !title) errors.title = 'Scrivi di cosa si tratta, es. «Abbonamento autostrada».';
  else if (title.length > 60) errors.title = 'Al massimo 60 caratteri.';

  if (draft.date !== null) {
    if (!isValidIsoDate(draft.date)) errors.date = 'Data non valida.';
    else if (type === 'serbatoio_gpl' && draft.date > options.today) {
      errors.date = 'La data di installazione o collaudo non può essere nel futuro.';
    }
  }

  let recurrenceMonths = ADMIN_DEFAULT_RECURRENCE[type];
  if (recurrenceEditable(type)) {
    if (draft.recurrenceText.trim()) {
      const months = parseIntegerInput(draft.recurrenceText);
      if (months === null || months <= 0 || months > MAX_RECURRENCE_MONTHS) {
        errors.recurrenceText = `Mesi non validi (da 1 a ${MAX_RECURRENCE_MONTHS}).`;
      } else recurrenceMonths = months;
    } else if (type === 'altro') recurrenceMonths = null;
    else errors.recurrenceText = 'Inserisci ogni quanti mesi si rinnova, es. 12.';
  }

  const notes = emptyToNull(draft.notes);
  if (notes !== null && notes.length > 1000) errors.notes = 'Al massimo 1.000 caratteri.';

  if (Object.keys(errors).length > 0) return { ok: false, errors };

  const date = draft.date;
  return {
    ok: true,
    value: {
      type,
      title: type === 'altro' ? title : null,
      dueDate: date === null ? null : type === 'serbatoio_gpl' ? gplTankDue(date) : date,
      recurrenceMonths,
      isEstimated: false,
      notes,
    },
  };
}

/**
 * Il bollo è quasi sempre uguale: «Segna come pagato» propone l'ultimo importo scritto (scelta dell'utente
 * del 27/12/2026). `history` va dalla più recente; le voci senza importo si saltano.
 */
export function lastBolloAmount(history: readonly AdminDeadline[]): string | null {
  const paid = history.find((d) => d.type === 'bollo' && (d.amountCents ?? 0) > 0);
  return paid ? (paid.amountCents! / 100).toFixed(2).replace('.', ',') : null;
}

/** Modulo "Segna come pagata/fatta". */
export interface DoneDraft {
  doneDate: IsoDate | null;
  amountText: string;
  /** Prossima scadenza proposta (modificabile); null = nessuna. */
  nextDueDate: IsoDate | null;
}

export interface DoneInput {
  doneDate: IsoDate;
  amountCents: number | null;
  nextDueDate: IsoDate | null;
}

export type DoneValidation =
  | { ok: true; value: DoneInput }
  | { ok: false; errors: Partial<Record<keyof DoneDraft, string>> };

/**
 * Controlla il modulo "Segna come pagata/fatta".
 * La prossima scadenza è obbligatoria, tranne per "altro" (che può non ripetersi).
 */
export function validateDoneDraft(draft: DoneDraft, options: { type: AdminType; today: IsoDate }): DoneValidation {
  const errors: Partial<Record<keyof DoneDraft, string>> = {};
  const amountCents = checkDateAndAmount(draft, options.today, errors);

  if (draft.nextDueDate === null) {
    if (options.type !== 'altro') errors.nextDueDate = 'Scegli la data della prossima scadenza.';
  } else if (!isValidIsoDate(draft.nextDueDate)) errors.nextDueDate = 'Data non valida.';
  else if (draft.doneDate && draft.nextDueDate <= draft.doneDate) {
    errors.nextDueDate = 'La prossima scadenza deve essere dopo la data indicata sopra.';
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, value: { doneDate: draft.doneDate as IsoDate, amountCents, nextDueDate: draft.nextDueDate } };
}

/** Controlli comuni di data e importo, per "Segna come pagata/fatta" e «Modifica» dello Storico. */
function checkDateAndAmount(
  draft: PaymentDraft,
  today: IsoDate,
  errors: Partial<Record<keyof PaymentDraft, string>>,
): number | null {
  if (!draft.doneDate) errors.doneDate = 'Scegli la data.';
  else if (!isValidIsoDate(draft.doneDate)) errors.doneDate = 'Data non valida.';
  else if (draft.doneDate > today) errors.doneDate = 'La data non può essere nel futuro.';

  if (!draft.amountText.trim()) return null;
  const amountCents = parseEuroInput(draft.amountText);
  if (amountCents === null) errors.amountText = 'Importo non valido: scrivi ad esempio 350,00.';
  else if (amountCents > MAX_COST_CENTS) errors.amountText = 'Importo troppo alto: controlla le cifre.';
  return amountCents;
}

/* ---------- «Modifica» dello Storico (v1.6, scelta dell'utente del 16/12/2026) ---------- */

/** Modulo «Modifica» dello Storico: data e importo di una scadenza già pagata o fatta. */
export interface PaymentDraft {
  doneDate: IsoDate | null;
  amountText: string;
}

export interface PaymentInput {
  doneDate: IsoDate;
  amountCents: number | null;
}

export type PaymentValidation =
  | { ok: true; value: PaymentInput }
  | { ok: false; errors: Partial<Record<keyof PaymentDraft, string>> };

/** Controlla il modulo «Modifica» dello Storico: data obbligatoria e non nel futuro, importo facoltativo. */
export function validatePaymentDraft(draft: PaymentDraft, today: IsoDate): PaymentValidation {
  const errors: Partial<Record<keyof PaymentDraft, string>> = {};
  const amountCents = checkDateAndAmount(draft, today, errors);
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, value: { doneDate: draft.doneDate as IsoDate, amountCents } };
}

/** Etichetta della data di pagamento o esecuzione, per tipo di scadenza. */
export const DONE_DATE_LABELS: Record<AdminType, string> = {
  assicurazione: 'Data del pagamento',
  bollo: 'Data del pagamento',
  revisione: 'Data in cui è stata fatta',
  serbatoio_gpl: 'Data del nuovo collaudo o della sostituzione',
  gomme_invernali: 'Data in cui le hai montate',
  gomme_estive: 'Data in cui le hai montate',
  altro: 'Data',
};

/* ---------- Cambio gomme (v1.1) ---------- */

/** Modulo "Cambio gomme": le date "entro il" dei promemoria da creare. */
export interface TyreDraft {
  dates: Partial<Record<TyreType, IsoDate | null>>;
  notes: string;
}

export type TyreField = TyreType | 'notes';

export type TyreValidation =
  | { ok: true; value: DeadlineInput[] }
  | { ok: false; errors: Partial<Record<TyreField, string>> };

/**
 * Controlla il modulo del cambio gomme per i promemoria che mancano (di solito tutti e due).
 * Le date servono: senza, il promemoria non avviserebbe mai. Si ripetono ogni anno.
 */
export function validateTyreDraft(draft: TyreDraft, missing: readonly TyreType[]): TyreValidation {
  const errors: Partial<Record<TyreField, string>> = {};
  for (const type of missing) {
    const date = draft.dates[type] ?? null;
    if (date === null) errors[type] = 'Inserisci la data.';
    else if (!isValidIsoDate(date)) errors[type] = 'Data non valida.';
  }
  const notes = emptyToNull(draft.notes);
  if (notes !== null && notes.length > 1000) errors.notes = 'Al massimo 1.000 caratteri.';
  if (missing.length === 0 || Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: missing.map((type) => ({
      type,
      title: null,
      dueDate: draft.dates[type] as IsoDate,
      recurrenceMonths: ADMIN_DEFAULT_RECURRENCE[type],
      isEstimated: false,
      notes,
    })),
  };
}

/**
 * I km di «Segna come fatta» della revisione e del collaudo del serbatoio GPL (21/12/2026, P82):
 * servono all'intervento che si crea insieme. Obbligatori, come nel modulo dell'intervento.
 */
export function validateDoneKm(text: string): { ok: true; km: number } | { ok: false; error: string } {
  if (!text.trim()) return { ok: false, error: 'Inserisci i km del contachilometri.' };
  const km = parseIntegerInput(text);
  if (km === null || km > MAX_KM) return { ok: false, error: 'Km non validi: scrivi solo numeri, es. 193000.' };
  return { ok: true, km };
}
