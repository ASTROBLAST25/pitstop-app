/**
 * Categorie dell'utente (v1.1, SPEC.md §5.3, §6.2 "Categorie", P36): nome e icona, da Impostazioni →
 * Categorie. Quelle già pronte (service.ts) restano fisse; eliminando una categoria dell'utente, i
 * suoi interventi e piani passano ad "Altro".
 */
import type { IconName } from '@/components/ui';

import { allCategories } from './service';

/** Icone tra cui scegliere, la prima è quella proposta. */
export const CUSTOM_CATEGORY_ICONS: readonly IconName[] = [
  'label',
  'build',
  'handyman',
  'engineering',
  'car_repair',
  'directions_car',
  'local_car_wash',
  'cleaning_services',
  'ac_unit',
  'air',
  'water_drop',
  'oil_barrel',
  'tire_repair',
  'battery_charging_full',
  'electrical_services',
  'lightbulb',
  'speed',
  'key',
  'shield',
  'local_parking',
  'toll',
  'receipt_long',
  'music_note',
  'star',
];

export function isCustomCategoryIcon(icon: string): icon is IconName {
  return (CUSTOM_CATEGORY_ICONS as readonly string[]).includes(icon);
}

export const MAX_CATEGORY_NAME = 30;
export const MAX_CUSTOM_CATEGORIES = 30;

export interface CategoryDraft {
  name: string;
  icon: string;
}

export type CategoryValidation =
  | { ok: true; value: { name: string; icon: IconName } }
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
 * quelle già pronte; icona tra quelle proposte. `editingKey`: la categoria che si sta modificando.
 */
export function validateCategoryDraft(draft: CategoryDraft, editingKey: string | null = null): CategoryValidation {
  const errors: Partial<Record<keyof CategoryDraft, string>> = {};
  const name = draft.name.replace(/\s+/g, ' ').trim();
  if (!name) errors.name = 'Scrivi il nome della categoria.';
  else if (name.length > MAX_CATEGORY_NAME) errors.name = `Al massimo ${MAX_CATEGORY_NAME} caratteri.`;
  else {
    const key = categoryNameKey(name);
    const same = allCategories().find((c) => c.key !== editingKey && categoryNameKey(c.label) === key);
    if (same) errors.name = same.custom ? 'Hai già una categoria con questo nome.' : `"${same.label}" c'è già tra le categorie pronte.`;
  }
  if (!isCustomCategoryIcon(draft.icon)) errors.icon = "Scegli un'icona.";
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, value: { name, icon: draft.icon as IconName } };
}

/** "3 interventi e 1 piano", "nessun intervento o piano". */
export function describeCategoryUse(services: number, plans: number): string {
  const parts: string[] = [];
  if (services > 0) parts.push(services === 1 ? '1 intervento' : `${services} interventi`);
  if (plans > 0) parts.push(plans === 1 ? '1 piano' : `${plans} piani`);
  return parts.length > 0 ? parts.join(' e ') : 'nessun intervento o piano';
}
