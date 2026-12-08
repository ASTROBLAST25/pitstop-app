/**
 * Categorie dell'utente nel database (v1.1, SPEC.md §5.3 tabella custom_categories, P36).
 *
 * - L'id comincia con "c_" ed è anche la chiave salvata in interventi e piani.
 * - Eliminare una categoria sposta prima i suoi interventi e piani in "Altro", nella stessa
 *   transazione: nessun intervento resta con una categoria che non esiste più.
 */
import { nowTimestamp } from '@/domain/clock';
import { CUSTOM_CATEGORY_PREFIX, type CustomCategoryKey } from '@/domain/service';

import type { Db } from './database';
import { newId } from './ids';

export interface CustomCategory {
  id: CustomCategoryKey;
  name: string;
  icon: string;
  createdAt: string;
  updatedAt: string;
}

interface CategoryRow {
  id: string;
  name: string;
  icon: string;
  created_at: string;
  updated_at: string;
}

const toCategory = (row: CategoryRow): CustomCategory => ({
  id: row.id as CustomCategoryKey,
  name: row.name,
  icon: row.icon,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

export async function listCustomCategories(db: Db): Promise<CustomCategory[]> {
  const rows = await db.getAllAsync<CategoryRow>('SELECT * FROM custom_categories ORDER BY created_at, id');
  return rows.map(toCategory);
}

export async function getCustomCategory(db: Db, id: string): Promise<CustomCategory | null> {
  const row = await db.getFirstAsync<CategoryRow>('SELECT * FROM custom_categories WHERE id = ?', [id]);
  return row ? toCategory(row) : null;
}

export async function createCustomCategory(db: Db, input: { name: string; icon: string }): Promise<CustomCategoryKey> {
  const id = `${CUSTOM_CATEGORY_PREFIX}${newId()}` as CustomCategoryKey;
  const now = nowTimestamp();
  await db.runAsync('INSERT INTO custom_categories (id, name, icon, created_at, updated_at) VALUES (?, ?, ?, ?, ?)', [
    id,
    input.name,
    input.icon,
    now,
    now,
  ]);
  return id;
}

export async function updateCustomCategory(db: Db, id: string, input: { name: string; icon: string }): Promise<void> {
  await db.runAsync('UPDATE custom_categories SET name = ?, icon = ?, updated_at = ? WHERE id = ?', [
    input.name,
    input.icon,
    nowTimestamp(),
    id,
  ]);
}

/** Quanti interventi e piani (di tutti i veicoli, anche archiviati) usano la categoria. */
export async function countCategoryUse(db: Db, key: string): Promise<{ services: number; plans: number }> {
  const row = await db.getFirstAsync<{ services: number; plans: number }>(
    `SELECT (SELECT COUNT(*) FROM service_records WHERE category = ?) AS services,
            (SELECT COUNT(*) FROM maintenance_plans WHERE category = ?) AS plans`,
    [key, key],
  );
  return { services: row?.services ?? 0, plans: row?.plans ?? 0 };
}

/** Elimina la categoria; i suoi interventi e piani passano ad "Altro". Restituisce quanti ne ha spostati. */
export async function deleteCustomCategory(db: Db, id: string): Promise<{ services: number; plans: number }> {
  const moved = { services: 0, plans: 0 };
  await db.transaction(async (tx) => {
    const now = nowTimestamp();
    moved.services = (
      await tx.runAsync("UPDATE service_records SET category = 'altro', updated_at = ? WHERE category = ?", [now, id])
    ).changes;
    moved.plans = (
      await tx.runAsync("UPDATE maintenance_plans SET category = 'altro', updated_at = ? WHERE category = ?", [now, id])
    ).changes;
    await tx.runAsync('DELETE FROM custom_categories WHERE id = ?', [id]);
  });
  return moved;
}

/** Per ogni categoria usata: quanti interventi e quanti piani (di tutti i veicoli). */
export async function categoryUseCounts(db: Db): Promise<Map<string, { services: number; plans: number }>> {
  const rows = await db.getAllAsync<{ category: string; services: number; plans: number }>(
    `SELECT category, SUM(services) AS services, SUM(plans) AS plans FROM (
       SELECT category, 1 AS services, 0 AS plans FROM service_records
       UNION ALL
       SELECT category, 0 AS services, 1 AS plans FROM maintenance_plans
     ) GROUP BY category`,
  );
  return new Map(rows.map((r) => [r.category, { services: r.services, plans: r.plans }]));
}
