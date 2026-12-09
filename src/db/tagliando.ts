/**
 * Dati per il tagliando come gruppo (v1.1, SPEC.md §5.7 e §6.2 S5): "Sistema il tagliando" una
 * volta sola per auto e la tendina della scheda Scadenze aperta o chiusa.
 * I calcoli sono in domain/tagliando.ts.
 */
import { proposeTagliandoFixes, type TagliandoFixes } from '@/domain/tagliando';
import type { Vehicle } from '@/domain/vehicle';

import type { Db } from './database';
import { listPlans } from './plans';
import { getSetting, setSetting, SETTING_KEYS } from './settings';

async function reviewedIds(db: Db): Promise<string[]> {
  const value = await getSetting<unknown>(db, SETTING_KEYS.tagliandoReviewed);
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
}

export async function isTagliandoReviewed(db: Db, vehicleId: string): Promise<boolean> {
  return (await reviewedIds(db)).includes(vehicleId);
}

/** Dopo "Applica" o "Non ora", e per le auto create con i piani proposti: la proposta non ricompare da sola. */
export async function markTagliandoReviewed(db: Db, vehicleId: string): Promise<void> {
  const ids = await reviewedIds(db);
  if (!ids.includes(vehicleId)) await setSetting(db, SETTING_KEYS.tagliandoReviewed, [...ids, vehicleId]);
}

/** Le modifiche proposte per il tagliando di un veicolo (vuote se non ce ne sono). */
export async function loadTagliandoFixes(db: Db, vehicle: Vehicle): Promise<TagliandoFixes> {
  return proposeTagliandoFixes(vehicle.fuelType, vehicle, await listPlans(db, vehicle.id));
}

export async function isTagliandoOpen(db: Db): Promise<boolean> {
  return (await getSetting<boolean>(db, SETTING_KEYS.deadlinesTagliandoOpen)) === true;
}

export async function setTagliandoOpen(db: Db, open: boolean): Promise<void> {
  await setSetting(db, SETTING_KEYS.deadlinesTagliandoOpen, open);
}
