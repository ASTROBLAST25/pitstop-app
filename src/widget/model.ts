/**
 * Contenuto del widget "Prossime scadenze" (v1.1, SPEC.md §9.7, P37): l'auto selezionata e le sue
 * prossime scadenze, con gli stessi testi della Home. Niente importi, targa o note: il widget
 * resta visibile anche con il blocco attivo.
 *
 * Ogni riga ha anche l'icona e il colore dell'ambito, come nella scheda Scadenze.
 * Qui solo calcoli (provati con Jest); la grafica è in widget.tsx.
 */
import type { IconName } from '@/components/ui';
import { loadCategoryData } from '@/db/categories';
import { MIGRATIONS } from '@/db/migrations';
import type { Db } from '@/db/database';
import { getSchemaVersion } from '@/db/database';
import { loadVehicleDues, type NextDue, type VehicleDues } from '@/db/dues';
import { getSetting, SETTING_KEYS } from '@/db/settings';
import { listVehicles } from '@/db/vehicles';
import type { IsoDate } from '@/domain/clock';
import { isCustomCategoryIcon } from '@/domain/categories';
import { deadlineTitle } from '@/domain/deadline';
import { formatDate, groupThousands } from '@/domain/format';
import { daysBetween, describePlan, isTyreType, statusLabel, type DueStatus, type PlanSchedule } from '@/domain/schedule';
import { categoryInfo, resolveCategories, type CategoryInfo } from '@/domain/service';
import { ADMIN_ACCENTS, ADMIN_ICONS, planIcon } from '@/theme/accents';
import type { AccentName } from '@/theme/colors';

import type { WidgetTargetKind } from './link';

/** Nome del widget: lo stesso di app.config.ts. */
export const WIDGET_NAME = 'Scadenze';

export interface WidgetRow {
  id: string;
  /** Per il link del tocco: dettaglio del piano o della scadenza. */
  kind: WidgetTargetKind;
  title: string;
  status: DueStatus;
  /** "Scaduta", "In arrivo", "OK"… */
  statusText: string;
  /** Quanto manca e la data, tutte e due (scelta dell'utente): "tra 9 giorni · 17/12/2026". */
  summary: string;
  /** Icona (Material Symbols) e colore dell'ambito; null = grigio, come "Altro" e le categorie tue. */
  icon: IconName;
  accent: AccentName | null;
}

export type WidgetModel =
  | { kind: 'vehicle'; vehicleName: string; rows: WidgetRow[]; incompleteCount: number }
  | { kind: 'message'; text: string };

export const MESSAGES = {
  start: 'Apri PitStop e aggiungi la tua auto.',
  update: 'Apri PitStop per aggiornare il widget.',
  error: 'Scadenze non disponibili. Apri PitStop.',
  empty: 'Nessuna scadenza con una data.',
} as const;

const LATEST_VERSION = Math.max(...MIGRATIONS.map((m) => m.version));

/** Nome, icona e colore di una categoria: ad app chiusa si leggono dal database (loadWidgetModel). */
type InfoOf = (category: string) => CategoryInfo;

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

/** Come describePlan della Home, ma con quanto manca e la data insieme. */
function planSummary(schedule: PlanSchedule, today: IsoDate): string {
  const kmLeft = schedule.kmLeft;
  if (schedule.status === 'scaduto' && schedule.dueDate !== null && today > schedule.dueDate) return whenText(schedule.dueDate, today);
  if (schedule.status !== 'in_arrivo' && schedule.status !== 'ok') return describePlan(schedule, today);
  if (schedule.dueDate === null) return kmLeft !== null ? `mancano ${groupThousands(kmLeft)} km` : describePlan(schedule, today);
  const date = whenText(schedule.dueDate, today);
  return kmLeft !== null ? `${date} o tra ${groupThousands(kmLeft)} km` : date;
}

function row(due: NextDue, today: IsoDate, infoOf: InfoOf): WidgetRow {
  if (due.kind === 'tagliando') {
    // Il tagliando è una voce sola, con stato e scadenza del piano messo peggio (v1.1).
    const { lead, tagliando } = due.group;
    const summary = planSummary(lead.schedule, today);
    return {
      id: due.id,
      kind: 'tagliando',
      title: 'Tagliando',
      status: due.status,
      statusText: statusLabel(due.status, { dueToday: lead.schedule.dueToday }),
      summary: lead === tagliando ? summary : `${lead.plan.name}: ${summary}`,
      icon: planIcon(tagliando.plan, infoOf),
      accent: infoOf(tagliando.plan.category).accent,
    };
  }
  if (due.kind === 'piano') {
    return {
      id: due.id,
      kind: 'piano',
      title: due.plan.name,
      status: due.status,
      statusText: statusLabel(due.status, { dueToday: due.schedule.dueToday }),
      summary: planSummary(due.schedule, today),
      icon: planIcon(due.plan, infoOf),
      accent: infoOf(due.plan.category).accent,
    };
  }
  const d = due.deadline;
  // Le scadenze del widget hanno sempre la data (quelle da completare non ci sono).
  const when = d.dueDate === null ? '' : whenText(d.dueDate, today, { feminine: true, tyres: isTyreType(d.type) });
  return {
    id: due.id,
    kind: 'scadenza',
    title: deadlineTitle(d),
    status: due.status,
    statusText: statusLabel(due.status, { feminine: true, dueToday: due.schedule.dueToday }),
    summary: d.isEstimated ? `${when} (stimata)` : when,
    icon: ADMIN_ICONS[d.type],
    accent: ADMIN_ACCENTS[d.type],
  };
}

/** Dalle scadenze di un veicolo: le prossime (come nella Home), senza quelle da completare. */
export function widgetModelFromDues(vehicleName: string, dues: VehicleDues, infoOf: InfoOf = categoryInfo): WidgetModel {
  return {
    kind: 'vehicle',
    vehicleName,
    rows: dues.next.map((due) => row(due, dues.today, infoOf)),
    incompleteCount: dues.incompleteCount,
  };
}

/**
 * Legge dal database il veicolo selezionato e le sue scadenze. Solo letture: il widget può
 * girare ad app chiusa e non deve mai aggiornare la struttura o cambiare impostazioni.
 * Se il database è di un'altra versione (app aggiornata ma non ancora aperta) chiede di aprire l'app.
 */
export async function loadWidgetModel(db: Db, today: IsoDate): Promise<WidgetModel> {
  if ((await getSchemaVersion(db)) !== LATEST_VERSION) return { kind: 'message', text: MESSAGES.update };
  const vehicles = (await listVehicles(db)).filter((v) => !v.archived);
  if (vehicles.length === 0) return { kind: 'message', text: MESSAGES.start };
  const selectedId = await getSetting<string>(db, SETTING_KEYS.selectedVehicleId);
  // Come nell'app: se il veicolo selezionato non c'è più, il primo attivo (qui senza salvarlo).
  const vehicle = vehicles.find((v) => v.id === selectedId) ?? vehicles[0];
  // Ad app chiusa l'elenco in memoria è vuoto: icone e colori delle categorie si leggono qui,
  // con la stessa regola dell'app (resolveCategories).
  const { builtIn, custom } = resolveCategories(await loadCategoryData(db), isCustomCategoryIcon);
  const byKey = new Map([...builtIn, ...custom].map((c) => [c.key as string, c]));
  const infoOf: InfoOf = (category) => byKey.get(category) ?? builtIn[builtIn.length - 1];
  return widgetModelFromDues(vehicle.name, await loadVehicleDues(db, vehicle.id, today), infoOf);
}

/** Misure della grafica (dp), usate da widget.tsx e per contare le righe che entrano. */
export const LAYOUT = {
  padding: 10,
  header: 28,
  /** Riga: cerchio da 32, nome e testo sotto, 6 sopra e 6 sotto, linea di 1. */
  row: 45,
  bubble: 32,
} as const;

/** Quante scadenze entrano nell'altezza del widget (in dp), almeno una. */
export function rowsThatFit(heightDp: number): number {
  return Math.max(1, Math.floor((heightDp - LAYOUT.padding * 2 - LAYOUT.header) / LAYOUT.row));
}
