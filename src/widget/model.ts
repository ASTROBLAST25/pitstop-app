/**
 * Contenuto del widget "Prossime scadenze" (v1.1, SPEC.md §9.7, P37): l'auto selezionata e le sue
 * prossime scadenze, con gli stessi testi della Home. Niente importi, targa o note: il widget
 * resta visibile anche con il blocco attivo.
 *
 * Ogni riga ha anche l'icona e il colore dell'ambito, come nella scheda Scadenze.
 * Qui solo calcoli (provati con Jest); la grafica è in widget.tsx.
 */
import type { IconName } from '@/components/ui';
import { listCustomCategories } from '@/db/categories';
import { MIGRATIONS } from '@/db/migrations';
import type { Db } from '@/db/database';
import { getSchemaVersion } from '@/db/database';
import { loadVehicleDues, type Due, type VehicleDues } from '@/db/dues';
import { getSetting, SETTING_KEYS } from '@/db/settings';
import { listVehicles } from '@/db/vehicles';
import type { IsoDate } from '@/domain/clock';
import { isCustomCategoryIcon } from '@/domain/categories';
import { deadlineTitle } from '@/domain/deadline';
import { formatDate, groupThousands } from '@/domain/format';
import { daysBetween, describePlan, isTyreType, statusLabel, type DueStatus, type PlanSchedule } from '@/domain/schedule';
import { categoryIcon } from '@/domain/service';
import { ADMIN_ACCENTS, ADMIN_ICONS, CATEGORY_ACCENTS, planIcon } from '@/theme/accents';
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

/** Icona di una categoria: quelle dell'utente si leggono dal database (ad app chiusa non c'è altro). */
type IconOf = (category: string) => IconName;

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

function row(due: Due, today: IsoDate, iconOf: IconOf): WidgetRow {
  if (due.kind === 'piano') {
    return {
      id: due.id,
      kind: 'piano',
      title: due.plan.name,
      status: due.status,
      statusText: statusLabel(due.status, { dueToday: due.schedule.dueToday }),
      summary: planSummary(due.schedule, today),
      icon: planIcon(due.plan, iconOf),
      accent: CATEGORY_ACCENTS[due.plan.category] ?? null,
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
export function widgetModelFromDues(vehicleName: string, dues: VehicleDues, iconOf: IconOf = categoryIcon): WidgetModel {
  return {
    kind: 'vehicle',
    vehicleName,
    rows: dues.next.map((due) => row(due, dues.today, iconOf)),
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
  const customIcons = new Map((await listCustomCategories(db)).map((c) => [c.id as string, c.icon]));
  const iconOf: IconOf = (category) => {
    const icon = customIcons.get(category);
    if (icon === undefined) return categoryIcon(category);
    return isCustomCategoryIcon(icon) ? icon : 'label'; // come in setCustomCategories
  };
  return widgetModelFromDues(vehicle.name, await loadVehicleDues(db, vehicle.id, today), iconOf);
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
