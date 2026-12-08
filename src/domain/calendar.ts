/**
 * "Aggiungi al calendario" (v1.1, SPEC.md §9.6, P35): l'evento già compilato che si apre nel
 * calendario del telefono, da salvare a mano. PitStop non legge e non modifica il calendario
 * (nessun permesso): se la data cambia, l'evento va corretto a mano.
 *
 * - Eventi di tutto il giorno, senza avvisi: gli avvisi restano quelli di PitStop.
 * - Scadenze: alla data di scadenza (per le gomme: "da montare entro").
 * - Piani: alla data più vicina tra la scadenza a tempo e la stima per i km (D_eff, §7.3).
 * - Niente pulsante se la data manca o è già passata.
 */
import type { IsoDate } from './clock';
import { deadlineTitle, type AdminDeadline } from './deadline';
import { formatDate } from './format';
import { describeRecurrence, explainPlan, isTyreType, type PlanSchedule } from './schedule';

export interface CalendarEventDraft {
  title: string;
  notes: string;
  /**
   * Mezzogiorno UTC del giorno, non la mezzanotte: a mezzogiorno è lo stesso giorno in ogni fuso
   * orario d'Europa, e i calendari non lo spostano al giorno prima o dopo. Samsung, per esempio,
   * mostra la fine alla mezzanotte del giorno dopo come un secondo giorno. Poi ogni calendario
   * salva l'evento di tutto il giorno a modo suo. Provato con Samsung e Google l'08/12/2026.
   */
  startDate: Date;
  /** Un'ora dopo l'inizio, sempre lo stesso giorno. */
  endDate: Date;
  allDay: true;
}

const FOOTER = 'Promemoria creato da PitStop: se la data cambia, aggiorna anche questo evento.';

function allDay(date: IsoDate): Pick<CalendarEventDraft, 'startDate' | 'endDate' | 'allDay'> {
  const [y, m, d] = date.split('-').map(Number);
  return {
    startDate: new Date(Date.UTC(y, m - 1, d, 12)),
    endDate: new Date(Date.UTC(y, m - 1, d, 13)),
    allDay: true,
  };
}

/** Evento di una scadenza aperta; null se non ha la data o se è già passata. */
export function deadlineCalendarEvent(
  deadline: Pick<AdminDeadline, 'type' | 'title' | 'dueDate' | 'isEstimated' | 'recurrenceMonths'>,
  vehicleName: string,
  today: IsoDate,
): CalendarEventDraft | null {
  const date = deadline.dueDate;
  if (!date || date < today) return null;
  const name = deadlineTitle(deadline);
  const tyres = isTyreType(deadline.type);
  const lines = [
    tyres ? `Da montare entro il ${formatDate(date)}.` : `Scade il ${formatDate(date)}.`,
    deadline.isEstimated ? 'Data stimata, da confermare.' : null,
    deadline.recurrenceMonths !== null ? `Si ripete ${describeRecurrence(deadline.recurrenceMonths)}.` : null,
    FOOTER,
  ];
  return {
    title: `${tyres ? `${name} da montare` : name} · ${vehicleName}`,
    notes: lines.filter((l): l is string => l !== null).join('\n'),
    ...allDay(date),
  };
}

/** Evento di un piano attivo; null se la scadenza non si può calcolare o se è già passata. */
export function planCalendarEvent(
  plan: { name: string },
  schedule: PlanSchedule,
  vehicleName: string,
  today: IsoDate,
): CalendarEventDraft | null {
  const date = schedule.effectiveDate;
  if (schedule.status === 'da_completare' || !date || date < today) return null;
  const lines = [explainPlan(schedule)];
  if (schedule.estDueDate !== null && schedule.estDueDate === date && schedule.dueDate !== date) {
    lines.push('La data dell\'evento è la stima per i km: se guidi di più o di meno, cambia.');
  }
  lines.push(FOOTER);
  return { title: `${plan.name} · ${vehicleName}`, notes: lines.join('\n'), ...allDay(date) };
}
