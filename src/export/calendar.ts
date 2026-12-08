/**
 * Apre il "nuovo evento" del calendario del telefono, già compilato (v1.1, SPEC.md §9.6).
 * Usa la finestra di Android (ACTION_INSERT): nessun permesso sul calendario, l'utente salva a mano.
 */
import { createEventInCalendarAsync } from 'expo-calendar/legacy';

import { notify } from '@/components/confirm';
import type { CalendarEventDraft } from '@/domain/calendar';

let opening = false;

/** Per i pulsanti "Aggiungi al calendario": un errore diventa un messaggio, un doppio tocco non apre due finestre. */
export async function addToCalendar(event: CalendarEventDraft): Promise<void> {
  if (opening) return;
  opening = true;
  try {
    await createEventInCalendarAsync(
      {
        title: event.title,
        notes: event.notes,
        startDate: event.startDate,
        endDate: event.endDate,
        allDay: event.allDay,
        // Niente fuso orario: con 'UTC' Google Calendar mette l'inizio al giorno prima.
      },
      // Nella stessa attività: con "Indietro" si torna a PitStop.
      { startNewActivityTask: false },
    );
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    notify(
      'Calendario non aperto',
      `Non riesco ad aprire il calendario: forse sul telefono non c'è un'app calendario. (${detail})`,
    );
  } finally {
    opening = false;
  }
}
