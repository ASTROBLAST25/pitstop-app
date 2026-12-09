/**
 * Dati per il tagliando come gruppo (v1.1, SPEC.md §5.7 e §6.2 S5): la tendina della scheda
 * Scadenze aperta o chiusa. "Sistema il tagliando" non c'è più (P50). I calcoli sono in domain/tagliando.ts.
 */
import type { Db } from './database';
import { getSetting, setSetting, SETTING_KEYS } from './settings';

export async function isTagliandoOpen(db: Db): Promise<boolean> {
  return (await getSetting<boolean>(db, SETTING_KEYS.deadlinesTagliandoOpen)) === true;
}

export async function setTagliandoOpen(db: Db, open: boolean): Promise<void> {
  await setSetting(db, SETTING_KEYS.deadlinesTagliandoOpen, open);
}
