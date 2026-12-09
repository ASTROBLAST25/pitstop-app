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
import type { FuelKind } from '@/domain/fuel';
import type { AdminType } from '@/domain/schedule';
import { categoryInfo, type CategoryInfo } from '@/domain/service';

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
  olio: 'oil_barrel',
  candele: 'bolt',
  'filtro-aria': 'air',
  'filtro-abitacolo': 'mode_fan',
  'filtro-gpl': 'filter_alt',
  punterie: 'tune',
  'liquido-freni': 'water_drop',
  distribuzione: 'settings',
  'cinghia-servizi': 'settings',
  'liquido-refrigerante': 'thermostat',
  // Piani proposti per alimentazione (v1.1, domain/standard-plans.ts).
  'gpl-fase-liquida': 'filter_alt',
  valvole: 'tune',
  'filtro-gasolio': 'filter_alt',
  fap: 'air',
  candelette: 'thermostat',
  adblue: 'water_drop',
  // Freni nel tagliando (09/12/2026).
  'controllo-freni': 'fact_check',
  pastiglie: 'compress',
  dischi: 'stop_circle',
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
 * Icona del piano: quella della sua voce del modello, altrimenti quella della categoria. Se
 * l'icona della categoria l'ha scelta l'utente (categoria sua, o pronta con l'icona cambiata),
 * vale quella anche per le voci del modello: così si vede dappertutto (P38).
 */
export function planIcon(
  plan: { category: string; templateItemKey: string | null },
  infoOf: (category: string) => Pick<CategoryInfo, 'icon' | 'iconChosen'> = categoryInfo,
): IconName {
  const category = infoOf(plan.category);
  if (category.iconChosen) return category.icon;
  return (plan.templateItemKey && PLAN_ITEM_ICONS[plan.templateItemKey]) || category.icon;
}
