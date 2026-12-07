/**
 * Migrazioni della struttura del database (SPEC.md §5.4).
 *
 * Regole:
 * - non modificare MAI una migrazione già distribuita: aggiungerne una nuova con versione +1;
 * - ogni migrazione gira in una transazione insieme all'aggiornamento di PRAGMA user_version.
 *
 * Versione 1 (fase 1): veicoli, letture del contachilometri, impostazioni.
 * Le tabelle delle fasi successive (interventi, piani, scadenze, rifornimenti…) arriveranno
 * con nuove migrazioni.
 */
export interface Migration {
  version: number;
  name: string;
  sql: string;
}

export const MIGRATIONS: readonly Migration[] = [
  {
    version: 1,
    name: 'Veicoli, letture km e impostazioni',
    sql: `
      CREATE TABLE vehicles (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL,
        make TEXT NOT NULL,
        model TEXT NOT NULL,
        year INTEGER,
        fuel_type TEXT NOT NULL CHECK (fuel_type IN ('benzina', 'diesel', 'benzina_gpl', 'altro')),
        plate TEXT,
        registration_date TEXT,
        template_key TEXT,
        archived INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0, 1)),
        notes TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE odometer_readings (
        id TEXT PRIMARY KEY NOT NULL,
        vehicle_id TEXT NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
        date TEXT NOT NULL,
        km INTEGER NOT NULL CHECK (km >= 0),
        source TEXT NOT NULL CHECK (source IN ('iniziale', 'manuale', 'intervento', 'rifornimento')),
        source_id TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX idx_odometer_readings_vehicle_date ON odometer_readings (vehicle_id, date);

      CREATE TABLE settings (
        key TEXT PRIMARY KEY NOT NULL,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `,
  },
];
