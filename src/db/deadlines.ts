/**
 * Scadenze amministrative nel database (SPEC.md §5.3 admin_deadlines, §7.4).
 *
 * - Per ogni veicolo c'è al massimo UNA scadenza aperta per tipo (tranne "altro"): lo garantisce
 *   un indice unico nel database.
 * - "Segna come pagata/fatta" chiude la scadenza e crea la successiva (previous_id), in una transazione.
 */
import { nowTimestamp, type IsoDate } from '@/domain/clock';
import type { AdminDeadline, DeadlineInput, DeadlineStatus, DoneInput, PaymentInput } from '@/domain/deadline';
import { ADMIN_DEFAULT_RECURRENCE, ADMIN_LABELS, isTyreType, newCarDue, proposeNextDue, proposeRevision, type AdminType } from '@/domain/schedule';
import type { StandardDeadlineType } from '@/domain/standard-plans';

import type { Db } from './database';
import { newId } from './ids';

interface DeadlineRow {
  id: string;
  vehicle_id: string;
  type: AdminType;
  title: string | null;
  due_date: string | null;
  recurrence_months: number | null;
  is_estimated: number;
  status: DeadlineStatus;
  done_date: string | null;
  amount_cents: number | null;
  previous_id: string | null;
  notes: string | null;
  icon: string | null;
  created_at: string;
  updated_at: string;
}

function toDeadline(row: DeadlineRow): AdminDeadline {
  return {
    id: row.id,
    vehicleId: row.vehicle_id,
    type: row.type,
    title: row.title,
    dueDate: row.due_date,
    recurrenceMonths: row.recurrence_months,
    isEstimated: row.is_estimated === 1,
    status: row.status,
    doneDate: row.done_date,
    amountCents: row.amount_cents,
    previousId: row.previous_id,
    notes: row.notes,
    icon: row.icon ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** Errore comprensibile al posto di quello dell'indice unico. */
function friendlyError(error: unknown, type: AdminType): Error {
  const message = error instanceof Error ? error.message : String(error);
  if (/UNIQUE/i.test(message)) {
    return new Error(`C'è già una scadenza «${ADMIN_LABELS[type]}» aperta per quest'auto: modifica quella.`);
  }
  return error instanceof Error ? error : new Error(message);
}

export async function listOpenDeadlines(db: Db, vehicleId: string): Promise<AdminDeadline[]> {
  const rows = await db.getAllAsync<DeadlineRow>(
    "SELECT * FROM admin_deadlines WHERE vehicle_id = ? AND status = 'aperta' ORDER BY created_at",
    [vehicleId],
  );
  return rows.map(toDeadline);
}

export async function getDeadline(db: Db, id: string): Promise<AdminDeadline | null> {
  const row = await db.getFirstAsync<DeadlineRow>('SELECT * FROM admin_deadlines WHERE id = ?', [id]);
  return row ? toDeadline(row) : null;
}

/**
 * Storico: le scadenze già pagate o fatte dello stesso tipo (per "altro", con lo stesso titolo),
 * dalla più recente.
 */
export async function listDeadlineHistory(db: Db, deadline: AdminDeadline): Promise<AdminDeadline[]> {
  const rows = await db.getAllAsync<DeadlineRow>(
    `SELECT * FROM admin_deadlines
     WHERE vehicle_id = ? AND type = ? AND status = 'fatta' AND (type <> 'altro' OR title = ?)
     ORDER BY done_date DESC, created_at DESC`,
    [deadline.vehicleId, deadline.type, deadline.title],
  );
  return rows.map(toDeadline);
}

/** Tipi che hanno già una scadenza aperta (per nasconderli in "+ Scadenza"). */
export async function listOpenTypes(db: Db, vehicleId: string): Promise<AdminType[]> {
  const rows = await db.getAllAsync<{ type: AdminType }>(
    "SELECT DISTINCT type FROM admin_deadlines WHERE vehicle_id = ? AND status = 'aperta' AND type <> 'altro'",
    [vehicleId],
  );
  return rows.map((r) => r.type);
}

async function insertDeadline(
  db: Db,
  vehicleId: string,
  input: DeadlineInput,
  previousId: string | null = null,
): Promise<string> {
  const id = newId();
  const stamp = nowTimestamp();
  try {
    await db.runAsync(
      `INSERT INTO admin_deadlines (id, vehicle_id, type, title, due_date, recurrence_months, is_estimated, status,
         done_date, amount_cents, previous_id, notes, icon, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'aperta', NULL, NULL, ?, ?, ?, ?, ?)`,
      [
        id,
        vehicleId,
        input.type,
        input.title,
        input.dueDate,
        input.recurrenceMonths,
        input.isEstimated ? 1 : 0,
        previousId,
        input.notes,
        input.icon ?? null,
        stamp,
        stamp,
      ],
    );
  } catch (error) {
    throw friendlyError(error, input.type);
  }
  return id;
}

export async function createDeadline(db: Db, vehicleId: string, input: DeadlineInput): Promise<string> {
  return insertDeadline(db, vehicleId, input);
}

/** Più scadenze insieme, tutte o nessuna (es. cambio gomme: invernali ed estive). */
export async function createDeadlines(db: Db, vehicleId: string, inputs: readonly DeadlineInput[]): Promise<string[]> {
  const ids: string[] = [];
  await db.transaction(async (tx) => {
    for (const input of inputs) ids.push(await insertDeadline(tx, vehicleId, input));
  });
  return ids;
}

export async function updateDeadline(db: Db, id: string, input: DeadlineInput): Promise<void> {
  // L'icona cambia solo se il modulo la manda (icon assente = resta com'è), come nei lavori (plans.ts).
  const withIcon = input.icon !== undefined;
  const result = await db.runAsync(
    `UPDATE admin_deadlines SET title = ?, due_date = ?, recurrence_months = ?, is_estimated = ?, notes = ?,
       ${withIcon ? 'icon = ?, ' : ''}updated_at = ?
     WHERE id = ?`,
    [
      input.title,
      input.dueDate,
      input.recurrenceMonths,
      input.isEstimated ? 1 : 0,
      input.notes,
      ...(withIcon ? [input.icon ?? null] : []),
      nowTimestamp(),
      id,
    ],
  );
  if (result.changes === 0) throw new Error('Questa scadenza non esiste più.');
}

/** Solo la data (procedura guidata): una data inserita dall'utente non è più stimata. */
export async function setDeadlineDueDate(db: Db, id: string, dueDate: IsoDate | null, isEstimated = false): Promise<void> {
  await db.runAsync('UPDATE admin_deadlines SET due_date = ?, is_estimated = ?, updated_at = ? WHERE id = ?', [
    dueDate,
    isEstimated ? 1 : 0,
    nowTimestamp(),
    id,
  ]);
}

export async function deleteDeadline(db: Db, id: string): Promise<void> {
  await db.runAsync('DELETE FROM admin_deadlines WHERE id = ?', [id]);
}

/**
 * Segna come pagata o fatta: chiude la scadenza e, se c'è una prossima data, crea la successiva
 * (stesso tipo, titolo, ricorrenza e icona). Prima chiude, poi inserisce: l'indice unico resta rispettato.
 * Restituisce l'id della nuova scadenza, o null.
 */
export async function markDeadlineDone(db: Db, id: string, done: DoneInput): Promise<string | null> {
  let nextId: string | null = null;
  await db.transaction(async (tx) => {
    nextId = await closeDeadline(tx, id, done);
  });
  return nextId;
}

/** Il corpo di markDeadlineDone, da usare dentro una transazione. */
export async function closeDeadline(tx: Db, id: string, done: DoneInput): Promise<string | null> {
  const current = await getDeadline(tx, id);
  if (!current || current.status !== 'aperta') throw new Error('Questa scadenza non è più aperta.');
  await tx.runAsync(
    "UPDATE admin_deadlines SET status = 'fatta', done_date = ?, amount_cents = ?, is_estimated = 0, updated_at = ? WHERE id = ?",
    [done.doneDate, done.amountCents, nowTimestamp(), id],
  );
  if (done.nextDueDate === null) return null;
  return insertDeadline(
    tx,
    current.vehicleId,
    {
      type: current.type,
      title: current.title,
      dueDate: done.nextDueDate,
      recurrenceMonths: current.recurrenceMonths,
      isEstimated: false,
      notes: null,
      icon: current.icon,
    },
    id,
  );
}

/**
 * La scadenza aperta nata da questo pagamento (quella che ha `previous_id` uguale), o null.
 * Serve a «Modifica» dello Storico per proporre di spostare la prossima scadenza.
 */
export async function getNextOpenDeadline(db: Db, doneId: string): Promise<AdminDeadline | null> {
  const row = await db.getFirstAsync<DeadlineRow>(
    "SELECT * FROM admin_deadlines WHERE previous_id = ? AND status = 'aperta'",
    [doneId],
  );
  return row ? toDeadline(row) : null;
}

/**
 * Corregge data e importo di una scadenza già pagata o fatta (v1.6, scelta dell'utente del
 * 16/12/2026). Con `moveNext` sposta anche la data della prossima scadenza aperta (se l'utente ha
 * risposto «Sì, spostala»), nella stessa transazione.
 */
export async function updatePayment(
  db: Db,
  id: string,
  payment: PaymentInput,
  moveNext: { id: string; dueDate: IsoDate } | null = null,
): Promise<void> {
  await db.transaction(async (tx) => {
    const current = await getDeadline(tx, id);
    if (!current || current.status !== 'fatta') throw new Error('Questa voce dello storico non esiste più.');
    const stamp = nowTimestamp();
    await tx.runAsync('UPDATE admin_deadlines SET done_date = ?, amount_cents = ?, updated_at = ? WHERE id = ?', [
      payment.doneDate,
      payment.amountCents,
      stamp,
      id,
    ]);
    if (moveNext) {
      await tx.runAsync(
        "UPDATE admin_deadlines SET due_date = ?, is_estimated = 0, updated_at = ? WHERE id = ? AND status = 'aperta'",
        [moveNext.dueDate, stamp, moveNext.id],
      );
    }
  });
}

/**
 * Gomme montate con un intervento "Gomme" (v1.1, scelta dell'utente del 09/12/2026): chiude la
 * scadenza delle gomme estive o invernali alla data dell'intervento, senza importo (il costo sta
 * nell'intervento), e crea la prossima (stesso giorno dell'anno dopo). Da chiamare dentro una
 * transazione. Se la scadenza non è più aperta o non è delle gomme, non fa niente.
 */
export async function closeTyreDeadline(tx: Db, id: string, doneDate: IsoDate): Promise<void> {
  const current = await getDeadline(tx, id);
  if (!current || current.status !== 'aperta' || !isTyreType(current.type)) return;
  await closeDeadline(tx, id, {
    doneDate,
    amountCents: null,
    nextDueDate: proposeNextDue(current.type, current.dueDate, doneDate, current.recurrenceMonths),
  });
}

/**
 * Revisione o collaudo del serbatoio GPL registrati come intervento (21/12/2026, P82): chiude la
 * scadenza aperta di quel tipo alla data dell'intervento, senza importo (il costo sta
 * nell'intervento), e crea la prossima. Da chiamare dentro una transazione.
 * Non fa niente se non c'è una scadenza aperta, o se la data è prima dell'ultima già fatta (è una
 * revisione vecchia, registrata solo per lo storico). Restituisce l'id della prossima, o null.
 */
export async function closeDeadlineByService(
  tx: Db,
  vehicleId: string,
  type: 'revisione' | 'serbatoio_gpl',
  doneDate: IsoDate,
): Promise<string | null> {
  const open = await tx.getFirstAsync<DeadlineRow>(
    "SELECT * FROM admin_deadlines WHERE vehicle_id = ? AND type = ? AND status = 'aperta' ORDER BY created_at LIMIT 1",
    [vehicleId, type],
  );
  if (!open) return null;
  const last = await tx.getFirstAsync<{ done: string | null }>(
    "SELECT MAX(done_date) AS done FROM admin_deadlines WHERE vehicle_id = ? AND type = ? AND status = 'fatta'",
    [vehicleId, type],
  );
  if (last?.done && doneDate < last.done) return null;
  const current = toDeadline(open);
  return closeDeadline(tx, current.id, {
    doneDate,
    amountCents: null,
    nextDueDate: proposeNextDue(current.type, current.dueDate, doneDate, current.recurrenceMonths),
  });
}

/**
 * Registra una revisione (o altra scadenza) fatta in passato, solo per lo storico, e la collega
 * alla scadenza aperta. Usata dalla procedura guidata ("ultima revisione fatta il …").
 */
export async function recordPastDone(
  db: Db,
  open: AdminDeadline,
  doneDate: IsoDate,
  nextDueDate: IsoDate,
): Promise<void> {
  await db.transaction(async (tx) => {
    const id = newId();
    const stamp = nowTimestamp();
    await tx.runAsync(
      `INSERT INTO admin_deadlines (id, vehicle_id, type, title, due_date, recurrence_months, is_estimated, status,
         done_date, amount_cents, previous_id, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 0, 'fatta', ?, NULL, NULL, NULL, ?, ?)`,
      [id, open.vehicleId, open.type, open.title, doneDate, open.recurrenceMonths, doneDate, stamp, stamp],
    );
    await tx.runAsync(
      'UPDATE admin_deadlines SET due_date = ?, is_estimated = 0, previous_id = ?, updated_at = ? WHERE id = ?',
      [nextDueDate, id, stamp, open.id],
    );
  });
}

/**
 * Scadenze di un'auto appena inserita (domain/standard-plans.ts, proposeDeadlines): assicurazione, bollo,
 * revisione (stimata se c'è l'immatricolazione), serbatoio GPL. Salta i tipi che hanno già una
 * scadenza aperta. Da chiamare dentro una transazione.
 * Auto nuova (`isNew`, v1.1, SPEC P47): revisione e serbatoio GPL certi dall'immatricolazione.
 */
export async function insertStandardDeadlines(
  db: Db,
  vehicleId: string,
  deadlines: readonly { type: StandardDeadlineType; recurrenceMonths: number }[],
  options: { registrationDate: IsoDate | null; today: IsoDate; isNew?: boolean },
): Promise<void> {
  const open = await listOpenTypes(db, vehicleId);
  for (const d of deadlines) {
    if (open.includes(d.type)) continue;
    const certain =
      options.isNew && options.registrationDate !== null ? newCarDue(d.type, options.registrationDate, options.today) : null;
    const estimated = certain === null && d.type === 'revisione' && options.registrationDate !== null;
    await insertDeadline(db, vehicleId, {
      type: d.type,
      title: null,
      dueDate: certain ?? (estimated ? proposeRevision(options.registrationDate as IsoDate, options.today) : null),
      recurrenceMonths: d.recurrenceMonths ?? ADMIN_DEFAULT_RECURRENCE[d.type],
      isEstimated: estimated,
      notes: null,
    });
  }
}

/**
 * Quando cambia la data di immatricolazione, ricalcola la revisione aperta se è ancora una stima
 * (o se è "da completare"). Una data confermata dall'utente non viene toccata.
 */
export async function refreshEstimatedRevision(
  db: Db,
  vehicleId: string,
  registrationDate: IsoDate | null,
  today: IsoDate,
): Promise<void> {
  const row = await db.getFirstAsync<DeadlineRow>(
    "SELECT * FROM admin_deadlines WHERE vehicle_id = ? AND type = 'revisione' AND status = 'aperta'",
    [vehicleId],
  );
  if (!row || (row.is_estimated !== 1 && row.due_date !== null)) return;
  if (registrationDate === null) {
    await setDeadlineDueDate(db, row.id, null, false);
  } else {
    await setDeadlineDueDate(db, row.id, proposeRevision(registrationDate, today), true);
  }
}
