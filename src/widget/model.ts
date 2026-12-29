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
import { loadVehicleDues, nextDueSummary, type NextDue, type VehicleDues } from '@/db/dues';
import { getSetting, SETTING_KEYS } from '@/db/settings';
import { listVehicles } from '@/db/vehicles';
import type { IsoDate } from '@/domain/clock';
import { isCustomCategoryIcon } from '@/domain/categories';
import { deadlineTitle } from '@/domain/deadline';
import { afterStatusLabel, planSummary } from '@/domain/due-text';
import { adminFeminine, planFeminine, statusLabel, type DueStatus } from '@/domain/schedule';
import { categoryInfo, resolveCategories, type CategoryInfo } from '@/domain/service';
import { ADMIN_ACCENTS, adminIcon, planIcon } from '@/theme/accents';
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
  /** Quanto manca e la data, tutte e due (scelta dell'utente): "tra 9 giorni · 17/12/2026"; senza ripetere «scaduta» dell'etichetta. */
  summary: string;
  /** Icona (Material Symbols) e colore dell'ambito; null = grigio, come "Altro" e le categorie tue. */
  icon: IconName;
  accent: AccentName | null;
}

export type WidgetModel =
  | {
      kind: 'vehicle';
      vehicleName: string;
      /** Foto dell'auto (v1.4, P62): nome del file in allegati/, null = icona. */
      photoFile?: string | null;
      rows: WidgetRow[];
      incompleteCount: number;
    }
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

export { spanText, whenText } from '@/domain/due-text';

function row(due: NextDue, today: IsoDate, infoOf: InfoOf): WidgetRow {
  const summary = nextDueSummary(due, today);
  if (due.kind === 'tagliando') {
    // Il tagliando è una voce sola, con stato e scadenza del piano messo peggio (v1.1).
    const { lead, tagliando } = due.group;
    // Se è un suo pezzo a scadere prima, il nome va nel titolo: sotto, nella riga stretta del
    // widget, toglierebbe spazio a data e km.
    const piece = lead !== tagliando && lead.status !== 'da_completare' ? lead : null;
    return {
      id: due.id,
      kind: 'tagliando',
      title: piece ? `Tagliando · ${piece.plan.name}` : 'Tagliando',
      status: due.status,
      statusText: statusLabel(due.status, { dueToday: lead.schedule.dueToday }),
      summary: afterStatusLabel(piece ? planSummary(piece.schedule, today) : summary),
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
      statusText: statusLabel(due.status, { feminine: planFeminine(due.plan.serviceSlot), dueToday: due.schedule.dueToday }),
      summary: afterStatusLabel(summary),
      icon: planIcon(due.plan, infoOf),
      accent: infoOf(due.plan.category).accent,
    };
  }
  const d = due.deadline;
  return {
    id: due.id,
    kind: 'scadenza',
    title: deadlineTitle(d),
    status: due.status,
    statusText: statusLabel(due.status, { feminine: adminFeminine(d.type), dueToday: due.schedule.dueToday }),
    summary: afterStatusLabel(summary),
    icon: adminIcon(d.type, d.icon),
    accent: ADMIN_ACCENTS[d.type],
  };
}

/** Dalle scadenze di un veicolo: le prossime (come nella Home), senza quelle da completare. */
export function widgetModelFromDues(
  vehicleName: string,
  dues: VehicleDues,
  infoOf: InfoOf = categoryInfo,
  photoFile: string | null = null,
): WidgetModel {
  return {
    kind: 'vehicle',
    vehicleName,
    photoFile,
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
  return widgetModelFromDues(vehicle.name, await loadVehicleDues(db, vehicle.id, today), infoOf, vehicle.photoFile);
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
