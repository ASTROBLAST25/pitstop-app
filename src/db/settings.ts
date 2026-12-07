/**
 * Impostazioni dell'app: coppie chiave → valore salvate nel database (SPEC.md §5.3, tabella settings).
 * I valori sono salvati come JSON.
 */
import { nowTimestamp } from '@/domain/clock';

import type { Db } from './database';

export const SETTING_KEYS = {
  /** Veicolo mostrato nelle schede (id). */
  selectedVehicleId: 'selected_vehicle_id',
  /** true quando il primo avvio guidato è completato. */
  onboardingDone: 'onboarding_done',
  /** true quando la schermata che spiega le notifiche è già stata mostrata (SPEC.md §6.3). */
  notificationIntroShown: 'notification_intro_shown',
} as const;

export type SettingKey = (typeof SETTING_KEYS)[keyof typeof SETTING_KEYS];

export async function getSetting<T>(db: Db, key: SettingKey): Promise<T | null> {
  const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM settings WHERE key = ?', [key]);
  if (!row) return null;
  try {
    return JSON.parse(row.value) as T;
  } catch {
    return null;
  }
}

export async function setSetting(db: Db, key: SettingKey, value: unknown): Promise<void> {
  await db.runAsync(
    `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    [key, JSON.stringify(value), nowTimestamp()],
  );
}

export async function deleteSetting(db: Db, key: SettingKey): Promise<void> {
  await db.runAsync('DELETE FROM settings WHERE key = ?', [key]);
}
