/**
 * Calcolo delle notifiche da programmare (SPEC.md §7.5). Solo calcoli: la programmazione vera
 * con expo-notifications è in src/notifications/.
 *
 * IMPORTANTE: qui "adesso" è SEMPRE l'orologio vero del telefono, mai la data simulata degli
 * strumenti sviluppatore. La data simulata cambia solo ciò che si vede nell'app; le notifiche
 * sono allarmi reali e devono partire dalla data reale.
 *
 * Regole principali:
 * - tutti gli avvisi alle 9:00 ora locale; al massimo UNA notifica al giorno, che raggruppa
 *   gli avvisi di tutti i veicoli;
 * - scadenze a data: 30 giorni prima, 7 giorni prima, il giorno stesso (le scadenze che si ripetono
 *   ogni 1 o 2 mesi, es. la rata mensile dell'assicurazione: solo 7 giorni prima e il giorno stesso);
 * - piani a km: alle date stimate D_kpre ("mancano circa 2.000 km") e D_k ("probabilmente raggiunti");
 * - per un piano solo gli eventi con data ≤ D_eff, più i promemoria dopo D_eff;
 * - scadenze superate o probabilmente raggiunte: ogni 7 giorni (i prossimi 8);
 * - km non aggiornati (veicoli con piani a km attivi e completi): ultima lettura + 30 giorni, poi ogni 30 (i prossimi 3);
 *   si spegne in Impostazioni → Notifiche (v1.4, P63); da solo, toccandolo si apre «Aggiorna km» di quell'auto;
 * - niente eventi nel passato; un evento di oggi solo se sono le 9:00 non sono ancora passate;
 * - entro 400 giorni, al massimo 60 notifiche (le più vicine);
 * - piani e scadenze "da completare", piani disattivati e veicoli archiviati: nessuna notifica;
 * - backup vecchio: 30 giorni dopo l'ultimo backup (o dalla fine del primo avvio), poi ogni 7 (i prossimi 4);
 * - controllo del mese (v1.1, P58, solo se acceso in Impostazioni → Notifiche): il primo sabato di
 *   ogni mese, un avviso solo per tutte le auto non archiviate (gomme, olio, lavavetri, refrigerante).
 *   Non si spunta e non si ripete: torna il mese dopo. Sta dopo gli avvisi dei veicoli;
 * - il tuo anno (v1.6, P79, si spegne in Impostazioni → Notifiche): il 31 dicembre, un avviso solo
 *   per le auto non archiviate con dati in quell'anno («Il tuo 2026 con Rio e Panda è pronto»).
 *   Sta dopo gli avvisi dei veicoli, prima del controllo del mese e del backup;
 * - tagliando (v1.1, 09/12/2026): un avviso solo, "Tagliando". I suoi piani ("a ogni tagliando" e
 *   "quando tocca") stanno zitti se scadono insieme al tagliando o dopo; se scadono prima avvisano
 *   come "Tagliando: <piano>". Vale solo se il tagliando è attivo e completo.
 * Con gli stessi dati e lo stesso istante il risultato è sempre identico.
 */
import { APP_NAME } from './app-name';
import { toIsoDate, type IsoDate } from './clock';
import { formatDate, groupThousands, withArticle } from './format';
import { sortReadings, type Reading } from './odometer';
import {
  adminWarningDays,
  computePlanSchedule,
  daysBetween,
  KM_WARNING,
  isTyreType,
  kmContextFrom,
  minusDays,
  plusDays,
  type AdminType,
  type PlanBase,
  type PlanRule,
} from './schedule';

export const NOTIFY_HOUR = 9;
export const HORIZON_DAYS = 400;
export const MAX_NOTIFICATIONS = 60;
export const OVERDUE_EVERY_DAYS = 7;
export const OVERDUE_REMINDERS = 8;
export const KM_REMINDER_EVERY_DAYS = 30;
export const KM_REMINDERS = 3;
export const BACKUP_REMINDER_AFTER_DAYS = 30;
export const BACKUP_REMINDER_EVERY_DAYS = 7;
export const BACKUP_REMINDERS = 4;
export const BACKUP_REMINDER_TEXT = 'Fai un backup dei tuoi dati';
const DATE_WARNINGS = [30, 7, 0] as const;

export interface NotificationVehicle {
  id: string;
  name: string;
  archived: boolean;
  readings: readonly Reading[];
  plans: readonly {
    id: string;
    name: string;
    active: boolean;
    rule: PlanRule;
    /** Base già scelta (ultima esecuzione o ultimo intervento collegato). */
    base: PlanBase | null;
    /**
     * v1.1 (scelta dell'utente del 09/12/2026), solo con un tagliando attivo e completo:
     * 'tagliando' = è il tagliando (l'avviso si chiama "Tagliando"); 'membro' = piano "a ogni
     * tagliando" o "quando tocca": avvisa solo se scade prima del tagliando, come "Tagliando: <piano>".
     */
    tagliandoRole?: 'tagliando' | 'membro';
    /** Il nome si legge al femminile ("scaduta"): tutti i lavori tranne il tagliando (SPEC P103). */
    feminine?: boolean;
  }[];
  /** Solo le scadenze amministrative aperte. */
  deadlines: readonly {
    id: string;
    type: AdminType;
    title: string;
    dueDate: IsoDate | null;
    isEstimated: boolean;
    /** Ogni quanti mesi si ripete (null = non si ripete): 1 o 2 mesi = preavviso di 7 giorni. */
    recurrenceMonths: number | null;
  }[];
  /** Anni in cui il veicolo ha dati (v1.6, P79): per l'avviso «Il tuo anno» del 31/12. */
  activeYears?: readonly number[];
}

export interface PlannedNotification {
  /** Identificativo stabile: uno per giorno ("ag-2027-03-01"). */
  id: string;
  date: IsoDate;
  hour: number;
  title: string;
  body: string;
  /** Una riga per avviso. */
  lines: string[];
  /** Veicolo del primo avviso: toccando la notifica si apre la scheda Scadenze di quel veicolo. */
  vehicleId: string;
  /**
   * Cosa apre toccandola, secondo il primo avviso: 'scadenze' le Scadenze del veicolo, 'backup'
   * Backup e ripristino, 'controlli' (il controllo del mese) la Home, 'km' (solo se è l'unico
   * avviso, v1.4) «Aggiorna km» del veicolo, 'anno' (v1.6) il riepilogo dell'anno (vehicleId
   * vuoto = tutti i veicoli).
   */
  kind: 'scadenze' | 'backup' | 'controlli' | 'km' | 'anno';
}

/** Dati per il promemoria di backup (SPEC.md §7.5). */
export interface BackupReminderInput {
  /** Ultimo backup riuscito di qualsiasi tipo (ISO 8601), o null se mai fatto. */
  lastBackupAt: string | null;
  /** Fine del primo avvio (ISO 8601): da qui si conta se non c'è mai stato un backup. */
  firstLaunchDoneAt: string | null;
}

interface NotificationEvent {
  date: IsoDate;
  vehicleIndex: number;
  /** Ordine dentro il veicolo: piani, poi scadenze, poi promemoria km. */
  order: number;
  text: string;
  vehicleId: string;
  /** Controllo del mese e backup (non sono di un veicolo), promemoria dei km e il tuo anno. */
  kind?: 'backup' | 'controlli' | 'km' | 'anno';
}

/** I controlli del mese, scelti dall'utente il 13/12/2026. */
export const MONTHLY_CHECKS = "pressione delle gomme, livello dell'olio, liquido lavavetri e liquido refrigerante";
export const MONTHLY_CHECK_TITLE = 'Controllo del mese';

/** "Panda", "Panda e Rio", "Panda, Punto e Rio". */
export function joinNames(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} e ${names[names.length - 1]}`;
}

/** Il primo sabato di un mese (month da 1 a 12). */
export function firstSaturday(year: number, month: number): IsoDate {
  const weekday = new Date(Date.UTC(year, month - 1, 1)).getUTCDay(); // 0 = domenica, 6 = sabato
  const day = 1 + ((6 - weekday + 7) % 7);
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** Il controllo del mese: il primo sabato di ogni mese tra from e until, per tutte le auto. */
function monthlyCheckEvents(names: readonly string[], from: IsoDate, until: IsoDate): NotificationEvent[] {
  if (names.length === 0) return [];
  const text = `${MONTHLY_CHECK_TITLE} (${joinNames(names)}): ${MONTHLY_CHECKS}`;
  const events: NotificationEvent[] = [];
  let year = Number(from.slice(0, 4));
  let month = Number(from.slice(5, 7));
  for (;;) {
    const date = firstSaturday(year, month);
    if (date > until) break;
    if (date >= from) {
      events.push({ date, vehicleIndex: Number.MAX_SAFE_INTEGER - 1, order: 0, text, vehicleId: '', kind: 'controlli' });
    }
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  return events;
}

/** «Il tuo 2026 con Rio e Panda è pronto». */
export function yearRecapText(year: number, names: readonly string[]): string {
  // Due auto con lo stesso nome compaiono una volta sola.
  return `Il tuo ${year} con ${joinNames([...new Set(names)])} è pronto`;
}

/**
 * Il tuo anno (v1.6, P79): il 31/12 di ogni anno tra from e until, con le auto non archiviate che
 * hanno dati in quell'anno. Con un'auto sola apre il suo riepilogo, con più auto quello di tutti.
 */
function yearRecapEvents(vehicles: readonly NotificationVehicle[], from: IsoDate, until: IsoDate): NotificationEvent[] {
  const events: NotificationEvent[] = [];
  for (let year = Number(from.slice(0, 4)); year <= Number(until.slice(0, 4)); year++) {
    const date = `${year}-12-31`;
    if (date < from || date > until) continue;
    const withData = vehicles.filter((v) => !v.archived && (v.activeYears ?? []).includes(year));
    if (withData.length === 0) continue;
    events.push({
      date,
      vehicleIndex: Number.MAX_SAFE_INTEGER - 2,
      order: 0,
      text: yearRecapText(year, withData.map((v) => v.name)),
      vehicleId: withData.length === 1 ? withData[0].id : '',
      kind: 'anno',
    });
  }
  return events;
}

function daysText(days: number): string {
  return days === 1 ? '1 giorno' : `${days} giorni`;
}

/** "Revisione scaduta", "Bollo scaduto"; per "altro" il titolo è libero, quindi una frase neutra. */
function overdueDeadlineText(prefix: string, type: AdminType, days: number): string {
  if (type === 'altro') return `${prefix}: scadenza superata da ${daysText(days)}`;
  const word = type === 'bollo' || type === 'serbatoio_gpl' ? 'scaduto' : 'scaduta';
  return `${prefix} ${word} da ${daysText(days)}`;
}

/** Prima data in cui si può ancora programmare un avviso alle 9:00. */
function firstSchedulableDate(now: Date): IsoDate {
  const today = toIsoDate(now);
  return now.getHours() < NOTIFY_HOUR ? today : plusDays(today, 1);
}

/** Promemoria periodici anchor + every·k (k ≥ 1): i primi `count` non nel passato. */
function periodic(anchor: IsoDate, every: number, count: number, from: IsoDate): IsoDate[] {
  const gap = daysBetween(anchor, from);
  let k = Math.max(1, Math.ceil(gap / every));
  const dates: IsoDate[] = [];
  while (dates.length < count) {
    dates.push(plusDays(anchor, every * k));
    k += 1;
  }
  return dates;
}

/**
 * Promemoria di backup: 30 giorni dopo l'ultimo backup, poi ogni 7, i prossimi 4 non nel passato.
 * Senza backup si conta dalla fine del primo avvio. Stanno dopo gli avvisi dei veicoli.
 */
function backupEvents(input: BackupReminderInput, from: IsoDate): NotificationEvent[] {
  const anchorIso = input.lastBackupAt ?? input.firstLaunchDoneAt;
  if (!anchorIso) return [];
  const anchorTime = new Date(anchorIso);
  if (Number.isNaN(anchorTime.getTime())) return [];
  let first = plusDays(toIsoDate(anchorTime), BACKUP_REMINDER_AFTER_DAYS);
  if (first < from) {
    const steps = Math.ceil(daysBetween(first, from) / BACKUP_REMINDER_EVERY_DAYS);
    first = plusDays(first, steps * BACKUP_REMINDER_EVERY_DAYS);
  }
  return Array.from({ length: BACKUP_REMINDERS }, (_, k) => ({
    date: plusDays(first, k * BACKUP_REMINDER_EVERY_DAYS),
    vehicleIndex: Number.MAX_SAFE_INTEGER,
    order: 0,
    text: BACKUP_REMINDER_TEXT,
    vehicleId: '',
    kind: 'backup' as const,
  }));
}

/**
 * Avvisi "tra 30 giorni", "tra 7 giorni", "scade oggi" per una data di scadenza.
 * Con un preavviso più corto (warningDays) restano solo gli avvisi che ci stanno dentro.
 */
function dateWarnings(
  prefix: string,
  dueDate: IsoDate,
  estimated: boolean,
  warningDays: number = DATE_WARNINGS[0],
): { date: IsoDate; text: string }[] {
  const when = `${formatDate(dueDate)}${estimated ? ', data stimata' : ''}`;
  return DATE_WARNINGS.filter((before) => before <= warningDays).map((before) => ({
    date: minusDays(dueDate, before),
    text: before === 0 ? `${prefix} scade oggi (${when})` : `${prefix} tra ${before} giorni (${when})`,
  }));
}

function vehicleEvents(
  vehicle: NotificationVehicle,
  vehicleIndex: number,
  today: IsoDate,
  from: IsoDate,
  kmReminders: boolean,
): NotificationEvent[] {
  const events: NotificationEvent[] = [];
  let order = 0;
  const push = (date: IsoDate, text: string, itemOrder: number) =>
    events.push({ date, vehicleIndex, order: itemOrder, text, vehicleId: vehicle.id });

  const km = kmContextFrom(vehicle.readings);
  const sorted = sortReadings(vehicle.readings);

  /** Scadenza effettiva di un piano: la prima tra D_eff e il giorno in cui una lettura reale ha raggiunto i km. */
  const effectiveOf = (plan: NotificationVehicle['plans'][number]) => {
    const s = computePlanSchedule(plan.rule, plan.base, km, today);
    // Giorno in cui una lettura reale ha raggiunto i km della scadenza (in quel caso D_k non esiste più).
    const dueKm = s.dueKm;
    const baseDate = s.base?.date ?? '';
    const reached =
      dueKm !== null ? (sorted.find((r) => r.date >= baseDate && r.km >= dueKm)?.date ?? null) : null;
    let effective = s.effectiveDate;
    if (reached !== null && (effective === null || reached < effective)) effective = reached;
    return { s, reached, effective };
  };
  // Il tagliando del gruppo: i suoi piani avvisano solo se scadono prima di lui.
  const tagliandoPlan = vehicle.plans.find((p) => p.active && p.tagliandoRole === 'tagliando') ?? null;
  const tagliandoInfo = tagliandoPlan ? effectiveOf(tagliandoPlan) : null;
  // Un tagliando da completare non raggruppa: ogni piano avvisa con il suo nome.
  const grouped = tagliandoInfo !== null && tagliandoInfo.s.status !== 'da_completare';
  const tagliandoDate = grouped ? tagliandoInfo.effective : null;

  let hasKmPlans = false;
  for (const plan of vehicle.plans) {
    const itemOrder = order++;
    if (!plan.active) continue;
    const { s, reached, effective } = effectiveOf(plan);
    if (s.status === 'da_completare') continue;
    if (plan.rule.intervalKm !== null) hasKmPlans = true;
    if (effective === null) continue; // piano solo a km, senza stima e non ancora raggiunto
    const role = grouped ? plan.tagliandoRole : undefined;
    if (role === 'membro' && tagliandoDate !== null && effective >= tagliandoDate) continue;
    const prefix =
      role === 'tagliando'
        ? `${vehicle.name} · Tagliando`
        : role === 'membro'
          ? `${vehicle.name} · Tagliando: ${plan.name}`
          : `${vehicle.name} · ${plan.name}`;

    if (s.dueDate !== null) {
      for (const w of dateWarnings(prefix, s.dueDate, false)) if (w.date <= effective) push(w.date, w.text, itemOrder);
    }
    if (s.estWarnDate !== null && s.estWarnDate <= effective) {
      push(s.estWarnDate, `${prefix}: mancano circa ${groupThousands(KM_WARNING)} km`, itemOrder);
    }
    if (s.estDueDate !== null && s.estDueDate <= effective && s.estDueDate !== s.dueDate) {
      push(s.estDueDate, `${prefix}: forse hai raggiunto i km previsti: aggiornali`, itemOrder);
    }

    // Promemoria dopo D_eff, finché il piano non viene fatto.
    const anchor = effective;
    // "Probabilmente raggiunto": la scadenza effettiva è la data stimata per i km, non confermata da una lettura.
    const fromEstimate = reached === null && anchor === s.estDueDate && anchor !== s.dueDate;
    for (const date of periodic(anchor, OVERDUE_EVERY_DAYS, OVERDUE_REMINDERS, from)) {
      if (fromEstimate && (s.dueDate === null || date <= s.dueDate)) {
        push(date, `${prefix}: forse hai raggiunto i km da ${daysText(daysBetween(anchor, date))}: aggiornali`, itemOrder);
      } else {
        const since = fromEstimate ? (s.dueDate as IsoDate) : anchor;
        // "Tagliando: Filtro aria scaduto" resta al maschile: si parla del tagliando.
        const word = plan.feminine && role !== 'membro' ? 'scaduta' : 'scaduto';
        push(date, `${prefix} ${word} da ${daysText(daysBetween(since, date))}`, itemOrder);
      }
    }
  }

  for (const deadline of vehicle.deadlines) {
    const itemOrder = order++;
    if (deadline.dueDate === null) continue;
    const prefix = `${vehicle.name} · ${deadline.title}`;
    const warningDays = adminWarningDays(deadline.recurrenceMonths);
    if (isTyreType(deadline.type)) {
      // Le gomme non "scadono": vanno montate entro una data.
      const dueDate = deadline.dueDate;
      for (const before of DATE_WARNINGS.filter((b) => b <= warningDays)) {
        const text =
          before === 0
            ? `${prefix}: da montare entro oggi (${formatDate(dueDate)})`
            : `${prefix}: da montare entro ${withArticle('il', dueDate)}`;
        push(minusDays(dueDate, before), text, itemOrder);
      }
      for (const date of periodic(dueDate, OVERDUE_EVERY_DAYS, OVERDUE_REMINDERS, from)) {
        push(date, `${prefix}: da montare, in ritardo di ${daysText(daysBetween(dueDate, date))}`, itemOrder);
      }
      continue;
    }
    for (const w of dateWarnings(prefix, deadline.dueDate, deadline.isEstimated, warningDays)) push(w.date, w.text, itemOrder);
    for (const date of periodic(deadline.dueDate, OVERDUE_EVERY_DAYS, OVERDUE_REMINDERS, from)) {
      push(date, overdueDeadlineText(prefix, deadline.type, daysBetween(deadline.dueDate, date)), itemOrder);
    }
  }

  // Km non aggiornati: solo se il veicolo ha piani a km attivi e completi (e il promemoria è acceso).
  if (kmReminders && hasKmPlans && km.last) {
    const itemOrder = order++;
    const text = `${vehicle.name} · Aggiorna i km: ultimo dato ${withArticle('del', km.last.date)}`;
    for (const date of periodic(km.last.date, KM_REMINDER_EVERY_DAYS, KM_REMINDERS, from)) {
      events.push({ date, vehicleIndex, order: itemOrder, text, vehicleId: vehicle.id, kind: 'km' });
    }
  }

  return events;
}

/**
 * Le notifiche da programmare, una per giorno, ordinate per data.
 * @param now istante attuale secondo l'orologio VERO del telefono
 * @param monthlyCheck true se il controllo del mese è acceso (Impostazioni → Notifiche)
 * @param kmReminders false se il promemoria dei km è spento (Impostazioni → Notifiche, v1.4)
 * @param yearRecap false se l'avviso «Il tuo anno» è spento (Impostazioni → Notifiche, v1.6)
 */
export function planNotifications(
  vehicles: readonly NotificationVehicle[],
  now: Date,
  backup: BackupReminderInput | null = null,
  monthlyCheck = false,
  kmReminders = true,
  yearRecap = true,
): PlannedNotification[] {
  const today = toIsoDate(now);
  const from = firstSchedulableDate(now);
  const until = plusDays(today, HORIZON_DAYS);

  const events = vehicles
    .flatMap((v, i) => (v.archived ? [] : vehicleEvents(v, i, today, from, kmReminders)))
    .concat(yearRecap ? yearRecapEvents(vehicles, from, until) : [])
    .concat(monthlyCheck ? monthlyCheckEvents(vehicles.filter((v) => !v.archived).map((v) => v.name), from, until) : [])
    .concat(backup ? backupEvents(backup, from) : [])
    .filter((e) => e.date >= from && e.date <= until)
    .sort(
      (a, b) =>
        (a.date < b.date ? -1 : a.date > b.date ? 1 : 0) ||
        a.vehicleIndex - b.vehicleIndex ||
        a.order - b.order ||
        (a.text < b.text ? -1 : a.text > b.text ? 1 : 0),
    );

  const byDay = new Map<IsoDate, NotificationEvent[]>();
  for (const event of events) {
    const list = byDay.get(event.date);
    if (!list) byDay.set(event.date, [event]);
    else if (!list.some((e) => e.text === event.text)) list.push(event);
  }

  return [...byDay.entries()].slice(0, MAX_NOTIFICATIONS).map(([date, list]) => {
    const lines = list.map((e) => e.text);
    const single = lines.length === 1;
    // Il promemoria dei km apre «Aggiorna km» solo da solo: insieme ad altri avvisi, le Scadenze.
    const first = list[0].kind ?? 'scadenze';
    const kind = first === 'km' && !single ? 'scadenze' : first;
    // Il controllo del mese da solo: titolo corto, le auto e i controlli sotto.
    const monthlyAlone = single && kind === 'controlli';
    const singleBody =
      kind === 'backup'
        ? 'Tocca per salvare i tuoi dati.'
        : kind === 'km'
          ? 'Tocca per aggiornarli.'
          : kind === 'anno'
            ? 'Tocca per vederlo.'
            : 'Tocca per vedere le scadenze.';
    return {
      id: `ag-${date}`,
      date,
      hour: NOTIFY_HOUR,
      title: monthlyAlone ? MONTHLY_CHECK_TITLE : single ? lines[0] : `${APP_NAME} · ${lines.length} avvisi`,
      body: monthlyAlone ? lines[0].replace(/^Controllo del mese \((.*)\): /, '$1: ') : single ? singleBody : lines.join('\n'),
      lines,
      vehicleId: list[0].vehicleId,
      kind,
    };
  });
}
