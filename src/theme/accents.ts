/**
 * Colori e icone degli ambiti, senza componenti: li usano sia le schermate (visuals.tsx) sia il
 * widget "Prossime scadenze" (v1.1, SPEC.md §9.7), che si disegna anche ad app chiusa.
 * Ogni categoria di intervento/piano e ogni tipo di scadenza ha un suo colore (es. olio e filtri
 * marrone, impianto GPL azzurro, freni rosa), e i piani del modello hanno ciascuno la sua icona.
 * Lo STATO (scaduto, in arrivo, OK) non si legge da qui ma dall'etichetta colorata.
 */
import type { IconName } from '@/components/ui';
import type { FuelKind } from '@/domain/fuel';
import type { AdminType } from '@/domain/schedule';
import { categoryIcon } from '@/domain/service';

import type { AccentName, Palette } from './colors';

export const CATEGORY_ACCENTS: Record<string, AccentName | null> = {
  tagliando: 'blue',
  olio_filtri: 'brown',
  candele: 'purple',
  gomme: 'slate',
  freni: 'pink',
  distribuzione: 'indigo',
  batteria: 'olive',
  impianto_gpl: 'sky',
  carrozzeria: 'teal',
  altro: null,
};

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

/** Icone dei singoli piani dei modelli (template_item_key), per distinguerli tra loro. */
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
};

export function categoryColor(category: string, palette: Palette): string {
  const accent = CATEGORY_ACCENTS[category];
  return accent ? palette.accents[accent] : palette.muted;
}

export function adminColor(type: AdminType, palette: Palette): string {
  const accent = ADMIN_ACCENTS[type];
  return accent ? palette.accents[accent] : palette.muted;
}

/** Icona del piano: quella della sua voce del modello, altrimenti quella della categoria. */
export function planIcon(
  plan: { category: string; templateItemKey: string | null },
  iconOf: (category: string) => IconName = categoryIcon,
): IconName {
  return (plan.templateItemKey && PLAN_ITEM_ICONS[plan.templateItemKey]) || iconOf(plan.category);
}
