/**
 * Colori e icone degli ambiti, senza componenti: li usano sia le schermate (visuals.tsx) sia il
 * widget "Prossime scadenze" (v1.1, SPEC.md §9.7), che si disegna anche ad app chiusa.
 * Ogni categoria di intervento/piano e ogni tipo di scadenza ha un suo colore (es. olio e filtri
 * marrone, impianto GPL azzurro, freni rosa), e i piani del modello hanno ciascuno la sua icona.
 * Lo STATO (scaduto, in arrivo, OK) non si legge da qui ma dall'etichetta colorata.
 * Icona e colore delle categorie di intervento e piano invece stanno in CategoryInfo
 * (domain/service.ts), perché l'utente li può cambiare (P38).
 */
import type { IconName } from '@/components/ui';
import { isCustomCategoryIcon } from '@/domain/categories';
import type { FuelKind } from '@/domain/fuel';
import type { AdminType } from '@/domain/schedule';
import { categoryInfo, SERVICE_CATEGORIES, type CategoryInfo } from '@/domain/service';

import type { AccentName, Palette } from './colors';

export const ADMIN_ACCENTS: Record<AdminType, AccentName | null> = {
  assicurazione: 'teal',
  bollo: 'olive',
  revisione: 'purple',
  serbatoio_gpl: 'sky',
  // Come la categoria Gomme degli interventi: il colore è dell'ambito.
  gomme_invernali: 'slate',
  gomme_estive: 'slate',
  altro: 'slate',
};

/** Carburanti: GPL azzurro come l'impianto GPL, benzina verde oliva, diesel grigio ardesia. */
export const FUEL_ACCENTS: Record<FuelKind, AccentName> = {
  benzina: 'olive',
  diesel: 'slate',
  gpl: 'sky',
};

export const ADMIN_ICONS: Record<AdminType, IconName> = {
  assicurazione: 'verified_user',
  bollo: 'payments',
  revisione: 'fact_check',
  serbatoio_gpl: 'propane_tank',
  gomme_invernali: 'ac_unit',
  gomme_estive: 'sunny',
  altro: 'event',
};

/** Icone dei singoli piani proposti e dei vecchi modelli (template_item_key), per distinguerli tra loro. */
export const PLAN_ITEM_ICONS: Record<string, IconName> = {
  tagliando: 'build',
  olio: 'oil_can',
  candele: 'spark_plug',
  'filtro-aria': 'air',
  'filtro-abitacolo': 'mode_fan',
  'filtro-gpl': 'filter_alt',
  punterie: 'tune',
  'liquido-freni': 'brake_fluid',
  distribuzione: 'timing_belt',
  'cinghia-servizi': 'settings',
  'liquido-refrigerante': 'thermostat',
  // Piani proposti per alimentazione (v1.1, domain/standard-plans.ts).
  'gpl-fase-liquida': 'filter_alt',
  valvole: 'tune',
  'filtro-gasolio': 'filter_alt',
  fap: 'particulate_filter',
  candelette: 'glow_plug',
  adblue: 'water_drop',
  // Freni nel tagliando (09/12/2026).
  'controllo-freni': 'brake_check',
  pastiglie: 'brake_pad',
  dischi: 'brake_disc',
};

/** Il colore di un ambito (null = grigio). Quello delle categorie sta nel loro CategoryInfo. */
export function accentColor(accent: AccentName | null, palette: Palette): string {
  return accent ? palette.accents[accent] : palette.muted;
}

export function adminColor(type: AdminType, palette: Palette): string {
  const accent = ADMIN_ACCENTS[type];
  return accent ? palette.accents[accent] : palette.muted;
}

/**
 * L'icona di una scadenza: per «Altro» quella scelta (P122), se l'app sa disegnarla; altrimenti
 * quella del tipo (per «Altro» il calendario).
 */
export function adminIcon(type: AdminType, icon: string | null = null): IconName {
  return type === 'altro' && icon !== null && isPlanIcon(icon) ? icon : ADMIN_ICONS[type];
}

/**
 * Un'icona che l'app sa disegnare per un lavoro: una di quelle da scegliere, di un lavoro
 * consigliato o di un gruppo già pronto. Le altre (per esempio da un backup di una versione
 * futura) valgono come quella di partenza.
 */
export function isPlanIcon(icon: string): icon is IconName {
  return (
    isCustomCategoryIcon(icon) ||
    (Object.values(PLAN_ITEM_ICONS) as string[]).includes(icon) ||
    SERVICE_CATEGORIES.some((c) => c.icon === icon)
  );
}

/**
 * L'icona di partenza di un lavoro: quella della sua voce consigliata, altrimenti quella del
 * gruppo (la categoria).
 */
export function defaultPlanIcon(
  plan: { category: string; templateItemKey: string | null },
  infoOf: (category: string) => Pick<CategoryInfo, 'icon'> = categoryInfo,
): IconName {
  return (plan.templateItemKey && PLAN_ITEM_ICONS[plan.templateItemKey]) || infoOf(plan.category).icon;
}

/**
 * Icona del lavoro (v1.1, PROGETTO-LAVORI-10-12-2026): quella scelta per il lavoro, altrimenti
 * quella di partenza. Il colore invece è del gruppo.
 */
export function planIcon(
  plan: { category: string; templateItemKey: string | null; icon?: string | null },
  infoOf: (category: string) => Pick<CategoryInfo, 'icon'> = categoryInfo,
): IconName {
  if (plan.icon && isPlanIcon(plan.icon)) return plan.icon;
  return defaultPlanIcon(plan, infoOf);
}

/**
 * L'icona da salvare per un lavoro: null se è quella di partenza (così segue la sua voce o il
 * suo gruppo), altrimenti quella scelta.
 */
export function iconToStore(
  icon: IconName,
  plan: { category: string; templateItemKey: string | null },
  infoOf: (category: string) => Pick<CategoryInfo, 'icon'> = categoryInfo,
): IconName | null {
  return icon === defaultPlanIcon(plan, infoOf) ? null : icon;
}
