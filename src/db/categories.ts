/**
 * Categorie nel database (v1.1, SPEC.md §5.3 tabelle custom_categories e builtin_categories, P36, P38).
 *
 * - L'id comincia con "c_" ed è anche la chiave salvata in interventi e piani.
 * - Eliminare una categoria sposta prima i suoi interventi e piani in "Altro", nella stessa
 *   transazione: nessun intervento resta con una categoria che non esiste più.
 * - Delle categorie già pronte si salva solo quello che l'utente ha cambiato (icona, colore,
 *   nascosta dai moduli); se torna tutto com'era la riga si elimina.
 */
import { nowTimestamp } from '@/domain/clock';
import {
  CUSTOM_CATEGORY_PREFIX,
  type BuiltInCategory,
  type CategoryData,
  type CustomCategoryKey,
  type StoredBuiltInCategory,
} from '@/domain/service';

import type { Db } from './database';
import { newId } from './ids';

export interface CustomCategory {
  id: CustomCategoryKey;
  name: string;
  icon: string;
  /** Uno dei 9 colori dell'app; null = grigio. */
  color: string | null;
  createdAt: string;
  updatedAt: string;
}

interface CategoryRow {
  id: string;
  name: string;
  icon: string;
  color: string | null;
  created_at: string;
  updated_at: string;
}

const toCategory = (row: CategoryRow): CustomCategory => ({
  id: row.id as CustomCategoryKey,
  name: row.name,
  icon: row.icon,
  color: row.color,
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

export interface CustomCategoryInput {
  name: string;
  icon: string;
  color: string | null;
}

export async function createCustomCategory(db: Db, input: CustomCategoryInput): Promise<CustomCategoryKey> {
  const id = `${CUSTOM_CATEGORY_PREFIX}${newId()}` as CustomCategoryKey;
  const now = nowTimestamp();
  await db.runAsync('INSERT INTO custom_categories (id, name, icon, color, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)', [
    id,
    input.name,
    input.icon,
    input.color,
    now,
    now,
  ]);
  return id;
}

export async function updateCustomCategory(db: Db, id: string, input: CustomCategoryInput): Promise<void> {
  await db.runAsync('UPDATE custom_categories SET name = ?, icon = ?, color = ?, updated_at = ? WHERE id = ?', [
    input.name,
    input.icon,
    input.color,
    nowTimestamp(),
    id,
  ]);
}

/** Le modifiche dell'utente alle categorie pronte. */
export async function listBuiltInCategoryChanges(db: Db): Promise<StoredBuiltInCategory[]> {
  const rows = await db.getAllAsync<{ key: string; icon: string | null; color: string | null; hidden: number }>(
    'SELECT key, icon, color, hidden FROM builtin_categories ORDER BY key',
  );
  return rows.map((r) => ({ key: r.key, icon: r.icon, color: r.color, hidden: r.hidden === 1 }));
}

/** Tutto quello che serve per l'elenco delle categorie (app-state e widget). */
export async function loadCategoryData(db: Db): Promise<CategoryData> {
  const [custom, builtIn] = await Promise.all([listCustomCategories(db), listBuiltInCategoryChanges(db)]);
  return { custom, builtIn };
}

async function saveBuiltInRow(db: Db, key: BuiltInCategory, row: Omit<StoredBuiltInCategory, 'key'>): Promise<void> {
  if (row.icon === null && row.color === null && !row.hidden) {
    await db.runAsync('DELETE FROM builtin_categories WHERE key = ?', [key]);
    return;
  }
  await db.runAsync(
    `INSERT INTO builtin_categories (key, icon, color, hidden, updated_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET icon = excluded.icon, color = excluded.color, hidden = excluded.hidden, updated_at = excluded.updated_at`,
    [key, row.icon, row.color, row.hidden ? 1 : 0, nowTimestamp()],
  );
}

async function currentBuiltInRow(db: Db, key: BuiltInCategory): Promise<Omit<StoredBuiltInCategory, 'key'>> {
  const row = await db.getFirstAsync<{ icon: string | null; color: string | null; hidden: number }>(
    'SELECT icon, color, hidden FROM builtin_categories WHERE key = ?',
    [key],
  );
  return { icon: row?.icon ?? null, color: row?.color ?? null, hidden: row?.hidden === 1 };
}

/** Icona e colore di una categoria pronta (null = com'erano); "nascosta" resta com'era. */
export async function setBuiltInCategoryLook(
  db: Db,
  key: BuiltInCategory,
  look: { icon: string | null; color: string | null },
): Promise<void> {
  const current = await currentBuiltInRow(db, key);
  await saveBuiltInRow(db, key, { ...current, icon: look.icon, color: look.color });
}

/** Mostra o nasconde una categoria pronta nei moduli. "Altro" non si nasconde. */
export async function setBuiltInCategoryHidden(db: Db, key: BuiltInCategory, hidden: boolean): Promise<void> {
  if (key === 'altro' && hidden) throw new Error('La categoria «Altro» non si può nascondere.');
  const current = await currentBuiltInRow(db, key);
  await saveBuiltInRow(db, key, { ...current, hidden });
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
