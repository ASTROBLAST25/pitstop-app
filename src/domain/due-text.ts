/**
 * Testi brevi delle scadenze con quanto manca e la data insieme: "tra 9 giorni · 17/12/2026",
 * "tra 12 mesi · 01/12/2027 o tra 15.000 km". Usati dal widget (§9.7) e, dalla v1.1 (P43), dalle
 * righe compatte della scheda Scadenze.
 */
import type { IsoDate } from './clock';
import { formatDate, groupThousands } from './format';
import { DAYS_WARNING, daysBetween, describePlan, type PlanSchedule } from './schedule';

/** "9 giorni", "5 mesi", "2 anni": fino a 60 giorni in giorni, poi in mesi, da 2 anni in anni. */
export function spanText(days: number): string {
  if (days <= 60) return days === 1 ? '1 giorno' : `${days} giorni`;
  const months = Math.round(days / 30.44);
  if (months < 24) return `${months} mesi`;
  return `${Math.round(days / 365.25)} anni`;
}

/** Quanto manca e la data: "tra 9 giorni · 17/12/2026", "scaduta da 3 giorni · 05/12/2026", "da montare entro 5 mesi · 15/05/2027". */
export function whenText(date: IsoDate, today: IsoDate, options: { feminine?: boolean; tyres?: boolean } = {}): string {
  const days = daysBetween(today, date);
  let relative: string;
  if (options.tyres) {
    relative = days === 0 ? 'da montare entro oggi' : days > 0 ? `da montare entro ${spanText(days)}` : `da montare, in ritardo di ${spanText(-days)}`;
  } else {
    relative = days === 0 ? 'scade oggi' : days > 0 ? `tra ${spanText(days)}` : `${options.feminine ? 'scaduta' : 'scaduto'} da ${spanText(-days)}`;
  }
  return `${relative} · ${formatDate(date)}`;
}

/**
 * Accanto all'etichetta «Scaduta»/«Scaduto» il testo non la ripete: "scaduta da 3 giorni · …" → "da 3 giorni · …".
 * Il resto resta com'è (anche "Filtro aria: scaduto da…", che parla del pezzo e non del tagliando).
 */
export function afterStatusLabel(text: string): string {
  return text.replace(/^scadut[oa] (?=da )/, '');
}

/** true se a decidere la scadenza sono i km: ci si arriva prima della data, o (senza la media) sono quelli vicini. */
function kmFirst({ status, dueDate, effectiveDate, estDueDate }: PlanSchedule, today: IsoDate): boolean {
  if (dueDate === null || effectiveDate === null) return false;
  if (estDueDate === null) return status === 'in_arrivo' && daysBetween(today, dueDate) > DAYS_WARNING;
  return effectiveDate < dueDate;
}

/**
 * Come describePlan della Home, ma con quanto manca e la data insieme. Per primo quello che decide
 * (P102): "tra 1 km o tra 32 giorni · 28/01/2027" se i km arrivano prima della data.
 */
export function planSummary(schedule: PlanSchedule, today: IsoDate): string {
  const kmLeft = schedule.kmLeft;
  if (schedule.status === 'scaduto' && schedule.dueDate !== null && today > schedule.dueDate) return whenText(schedule.dueDate, today);
  if (schedule.status !== 'in_arrivo' && schedule.status !== 'ok') return describePlan(schedule, today);
  if (schedule.dueDate === null) return kmLeft !== null ? `mancano ${groupThousands(kmLeft)} km` : describePlan(schedule, today);
  const date = whenText(schedule.dueDate, today);
  if (kmLeft === null) return date;
  const km = `tra ${groupThousands(kmLeft)} km`;
  return kmFirst(schedule, today) ? `${km} o ${date}` : `${date} o ${km}`;
}
