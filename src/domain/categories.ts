/**
 * Categorie dell'utente (v1.1, SPEC.md §5.3, §6.2 "Categorie", P36 e P38): nome, icona e colore, da
 * Impostazioni → Categorie o dai moduli. Delle categorie già pronte (service.ts) si cambiano icona e
 * colore, non il nome; eliminando una categoria dell'utente, i suoi interventi e piani passano ad
 * "Altro".
 */
import type { IconName } from '@/components/ui';
import { ACCENT_CHOICES, isAccentName, type AccentName } from '@/theme/colors';

import { allCategories, builtInDefaults, type BuiltInCategory } from './service';

/**
 * Icone tra cui scegliere, divise in gruppi con un titolo (scelte dall'utente l'08/12/2026, P38;
 * il 10/12/2026 l'utente ne ha tolte 25 che non c'entrano con l'auto: RETIRED_CATEGORY_ICONS;
 * il 27/12/2026 ne ha aggiunte 5: Motore, Disco freno, Candela, Regolazioni, e Batteria auto, disegnata;
 * il 28/12/2026 ne ha tolte 8, aggiunte 3 e fatte ridisegnare 4; il 29/12/2026 altre 10, e 4 ridisegnate, P122).
 * Il nome italiano serve a TalkBack.
 */
export const CATEGORY_ICON_GROUPS: readonly { title: string; icons: readonly { icon: IconName; label: string }[] }[] = [
  {
    title: 'Parti dell\'auto',
    icons: [
      { icon: 'build', label: 'Attrezzi' },
      { icon: 'handyman', label: 'Riparazioni' },
      { icon: 'engineering', label: 'Meccanico' },
      { icon: 'car_repair', label: 'Officina' },
      { icon: 'engine', label: 'Motore' },
      { icon: 'settings', label: 'Ingranaggi' },
      { icon: 'tune', label: 'Regolazioni' },
      { icon: 'oil_can', label: 'Olio' },
      { icon: 'water_drop', label: 'Liquidi' },
      { icon: 'ac_unit', label: 'Clima' },
      { icon: 'mode_fan', label: 'Ventola' },
      { icon: 'thermostat', label: 'Temperatura' },
      { icon: 'air', label: 'Aria' },
      { icon: 'filter_alt', label: 'Filtro' },
      { icon: 'tire_repair', label: 'Gomme' },
      { icon: 'brake_disc', label: 'Disco freno' },
      { icon: 'battery_charging_full', label: 'Batteria' },
      { icon: 'car_battery', label: 'Batteria auto' },
      { icon: 'spark_plug', label: 'Candela' },
      { icon: 'electrical_services', label: 'Impianto elettrico' },
      { icon: 'electric_bolt', label: 'Elettricità' },
      { icon: 'lightbulb', label: 'Lampadine' },
      { icon: 'headlight', label: 'Fari' },
      { icon: 'speed', label: 'Contachilometri' },
      { icon: 'propane_tank', label: 'GPL o metano' },
      { icon: 'local_gas_station', label: 'Carburante' },
      { icon: 'ev_station', label: 'Ricarica' },
      { icon: 'car_seat', label: 'Sedili' },
      { icon: 'seat_belt', label: 'Cinture di sicurezza' },
      { icon: 'car_window', label: 'Vetri' },
      { icon: 'car_door', label: 'Portiere' },
      { icon: 'directions_car', label: 'Auto' },
      { icon: 'side_mirror', label: 'Specchietto' },
      { icon: 'colors', label: 'Colore' },
      { icon: 'minor_crash', label: 'Ammaccatura' },
      { icon: 'car_crash', label: 'Incidente' },
      { icon: 'shock_absorber', label: 'Ammortizzatori' },
      { icon: 'steering_wheel', label: 'Volante' },
      { icon: 'windshield_wiper', label: 'Tergicristalli' },
      { icon: 'muffler', label: 'Marmitta' },
    ],
  },
  {
    title: 'Pulizia e cura',
    icons: [
      { icon: 'local_car_wash', label: 'Autolavaggio' },
      { icon: 'cleaning_services', label: 'Pulizia' },
      { icon: 'wash', label: 'Lavaggio a mano' },
      { icon: 'vacuum', label: 'Aspirapolvere' },
      { icon: 'auto_awesome', label: 'Lucidatura' },
      { icon: 'brush', label: 'Spazzola' },
      { icon: 'format_paint', label: 'Vernice' },
      { icon: 'air_freshener', label: 'Profumatore' },
      { icon: 'dry_cleaning', label: 'Tappezzeria' },
      { icon: 'eco', label: 'Ecologico' },
    ],
  },
  {
    title: 'Documenti e pagamenti',
    icons: [
      { icon: 'label', label: 'Etichetta' },
      { icon: 'receipt_long', label: 'Scontrino' },
      { icon: 'description', label: 'Documento' },
      { icon: 'contract', label: 'Contratto' },
      { icon: 'fact_check', label: 'Controlli' },
      { icon: 'folder', label: 'Cartella' },
      { icon: 'badge', label: 'Patente' },
      { icon: 'payments', label: 'Contanti' },
      { icon: 'euro', label: 'Euro' },
      { icon: 'request_quote', label: 'Preventivo' },
      { icon: 'percent', label: 'Rata' },
      { icon: 'event_repeat', label: 'Abbonamento' },
      { icon: 'gavel', label: 'Multe' },
      { icon: 'local_police', label: 'Polizia' },
      { icon: 'shield', label: 'Assicurazione' },
      { icon: 'verified_user', label: 'Garanzia' },
    ],
  },
  {
    title: 'Viaggi e accessori',
    icons: [
      { icon: 'star', label: 'Preferito' },
      { icon: 'key', label: 'Chiavi' },
      { icon: 'local_parking', label: 'Parcheggio' },
      { icon: 'parking_meter', label: 'Parchimetro' },
      { icon: 'garage', label: 'Box' },
      { icon: 'toll', label: 'Pedaggio' },
      { icon: 'road', label: 'Strada' },
      { icon: 'speed_camera', label: 'Autovelox' },
      { icon: 'music_note', label: 'Musica' },
      { icon: 'bluetooth', label: 'Bluetooth' },
      { icon: 'usb', label: 'USB' },
      { icon: 'videocam', label: 'Telecamera' },
      { icon: 'child_friendly', label: 'Seggiolino' },
      { icon: 'medical_services', label: 'Pronto soccorso' },
      { icon: 'warning', label: 'Triangolo' },
      { icon: 'fire_extinguisher', label: 'Estintore' },
      { icon: 'sos', label: 'Emergenza' },
    ],
  },
];

/**
 * Icone che non si scelgono più (tolte dall'utente il 10, il 28 e il 29/12/2026), ma restano valide: un gruppo o un
 * lavoro che le aveva già le tiene, e nella scelta compaiono a parte ("Scelta prima").
 */
export const RETIRED_CATEGORY_ICONS: readonly { icon: IconName; label: string }[] = [
  { icon: 'soap', label: 'Sapone' },
  { icon: 'sanitizer', label: 'Igienizzante' },
  { icon: 'shower', label: 'Getto d\'acqua' },
  { icon: 'pets', label: 'Animali' },
  { icon: 'sunny', label: 'Sole' },
  { icon: 'umbrella', label: 'Pioggia' },
  { icon: 'recycling', label: 'Riciclo' },
  { icon: 'credit_card', label: 'Carta' },
  { icon: 'account_balance', label: 'Banca' },
  { icon: 'account_balance_wallet', label: 'Portafoglio' },
  { icon: 'shopping_cart', label: 'Acquisti' },
  { icon: 'sell', label: 'Vendita' },
  { icon: 'map', label: 'Mappa' },
  { icon: 'route', label: 'Percorso' },
  { icon: 'navigation', label: 'Navigatore' },
  { icon: 'luggage', label: 'Valigie' },
  { icon: 'backpack', label: 'Zaino' },
  { icon: 'car_rental', label: 'Noleggio' },
  { icon: 'local_shipping', label: 'Furgone' },
  { icon: 'two_wheeler', label: 'Moto' },
  { icon: 'pedal_bike', label: 'Bici' },
  { icon: 'camping', label: 'Campeggio' },
  { icon: 'beach_access', label: 'Mare' },
  { icon: 'downhill_skiing', label: 'Neve' },
  { icon: 'phone_android', label: 'Telefono' },
  // Tolte il 28/12/2026.
  { icon: 'mop', label: 'Mocio' },
  { icon: 'cleaning_bucket', label: 'Secchio' },
  { icon: 'receipt', label: 'Ricevuta' },
  { icon: 'assignment', label: 'Pratica' },
  { icon: 'id_card', label: 'Tessera' },
  { icon: 'savings', label: 'Risparmi' },
  { icon: 'handshake', label: 'Accordo' },
  { icon: 'imagesearch_roller', label: 'Ritocchi' },
  // Sostituite il 28/12/2026 dai disegni di olio, disco freno, candela e ammortizzatori.
  { icon: 'oil_barrel', label: 'Barile' },
  { icon: 'stop_circle', label: 'Disco' },
  { icon: 'bolt', label: 'Fulmine' },
  { icon: 'compress', label: 'Compressione' },
  // Sostituite il 29/12/2026 dai disegni di finestrino, portiera, fari e sedile dell'auto.
  { icon: 'window', label: 'Finestra' },
  { icon: 'door_front', label: 'Porta' },
  { icon: 'highlight', label: 'Torcia' },
  { icon: 'airline_seat_recline_normal', label: 'Sedile con persona' },
];

/** Le icone tra cui si sceglie oggi. */
export const OFFERED_CATEGORY_ICONS: readonly IconName[] = CATEGORY_ICON_GROUPS.flatMap((g) => g.icons.map((i) => i.icon));

/** Tutte le icone valide: quelle da scegliere più quelle tolte (le 24 della prima versione ci sono tutte). */
export const CUSTOM_CATEGORY_ICONS: readonly IconName[] = [...OFFERED_CATEGORY_ICONS, ...RETIRED_CATEGORY_ICONS.map((i) => i.icon)];

/** L'icona proposta per una categoria nuova. */
export const DEFAULT_CATEGORY_ICON: IconName = 'label';

/** Nome italiano di un'icona, per TalkBack. */
export function iconLabel(icon: IconName): string {
  for (const group of CATEGORY_ICON_GROUPS) {
    const found = group.icons.find((i) => i.icon === icon);
    if (found) return found.label;
  }
  const retired = RETIRED_CATEGORY_ICONS.find((i) => i.icon === icon);
  if (retired) return retired.label;
  return icon.replace(/_/g, ' ');
}

export function isCustomCategoryIcon(icon: string): icon is IconName {
  return (CUSTOM_CATEGORY_ICONS as readonly string[]).includes(icon);
}

/** Un'icona tra quelle che si scelgono oggi (non tra quelle tolte). */
export function isOfferedCategoryIcon(icon: string): icon is IconName {
  return (OFFERED_CATEGORY_ICONS as readonly string[]).includes(icon);
}

export const MAX_CATEGORY_NAME = 30;
export const MAX_CUSTOM_CATEGORIES = 30;

export interface CategoryDraft {
  name: string;
  icon: string;
  /** Uno dei 9 colori; null = grigio (solo le categorie create prima che ci fossero i colori). */
  color: AccentName | null;
}

export type CategoryValidation =
  | { ok: true; value: { name: string; icon: IconName; color: AccentName | null } }
  | { ok: false; errors: Partial<Record<keyof CategoryDraft, string>> };

/** Per confrontare i nomi: senza maiuscole, accenti e spazi in più. */
export function categoryNameKey(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Nome obbligatorio (al massimo 30 caratteri) e diverso da tutte le altre categorie, comprese
 * quelle già pronte (anche nascoste); icona tra quelle proposte; colore tra i 9 dell'app.
 * `editingKey`: la categoria che si sta modificando.
 */
export function validateCategoryDraft(draft: CategoryDraft, editingKey: string | null = null): CategoryValidation {
  const errors: Partial<Record<keyof CategoryDraft, string>> = {};
  const name = draft.name.replace(/\s+/g, ' ').trim();
  if (!name) errors.name = 'Scrivi il nome del gruppo.';
  else if (name.length > MAX_CATEGORY_NAME) errors.name = `Al massimo ${MAX_CATEGORY_NAME} caratteri.`;
  else {
    const key = categoryNameKey(name);
    const same = allCategories().find((c) => c.key !== editingKey && categoryNameKey(c.label) === key);
    if (same) errors.name = same.custom ? 'Hai già un gruppo con questo nome.' : `«${same.label}» c'è già tra i gruppi pronti.`;
  }
  if (!isCustomCategoryIcon(draft.icon)) errors.icon = "Scegli un'icona.";
  if (draft.color !== null && !isAccentName(draft.color)) errors.color = 'Scegli un colore.';
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, value: { name, icon: draft.icon as IconName, color: draft.color } };
}

/**
 * Icona e colore scelti per una categoria pronta, come si salvano: null dove sono quelli di
 * partenza. L'icona può essere quella di partenza (anche se non è tra le proposte) o una proposta.
 */
export function builtInChanges(
  key: BuiltInCategory,
  draft: { icon: string; color: AccentName | null },
): { ok: true; value: { icon: IconName | null; color: AccentName | null } } | { ok: false; error: string } {
  const defaults = builtInDefaults(key);
  if (draft.icon !== defaults.icon && !isCustomCategoryIcon(draft.icon)) return { ok: false, error: "Scegli un'icona." };
  if (draft.color !== null && !isAccentName(draft.color)) return { ok: false, error: 'Scegli un colore.' };
  return {
    ok: true,
    value: {
      icon: draft.icon === defaults.icon ? null : (draft.icon as IconName),
      color: draft.color === defaults.accent ? null : draft.color,
    },
  };
}

/**
 * Il colore proposto per una categoria nuova: il primo dei 9 che non usa nessun'altra categoria
 * dell'utente; se li usano già tutti, il primo tra i meno usati.
 */
export function firstFreeAccent(used: readonly (AccentName | null)[]): AccentName {
  let best = ACCENT_CHOICES[0].name;
  let bestCount = Infinity;
  for (const { name } of ACCENT_CHOICES) {
    const count = used.filter((u) => u === name).length;
    if (count < bestCount) {
      best = name;
      bestCount = count;
    }
  }
  return best;
}

/** "3 interventi e 1 piano", "nessun intervento o piano". */
export function describeCategoryUse(services: number, plans: number): string {
  const parts: string[] = [];
  if (services > 0) parts.push(services === 1 ? '1 intervento' : `${services} interventi`);
  if (plans > 0) parts.push(plans === 1 ? '1 lavoro' : `${plans} lavori`);
  return parts.length > 0 ? parts.join(' e ') : 'nessun intervento o lavoro';
}
