/**
 * Migrazioni della struttura del database (SPEC.md §5.4).
 *
 * Regole:
 * - non modificare MAI una migrazione già distribuita: aggiungerne una nuova con versione +1;
 * - ogni migrazione gira in una transazione insieme all'aggiornamento di PRAGMA user_version.
 *
 * Versione 1 (fase 1): veicoli, letture del contachilometri, impostazioni.
 * Versione 2 (fase 2): interventi e foto delle fatture.
 * Le tabelle delle fasi successive (piani, scadenze, rifornimenti…) arriveranno con nuove migrazioni.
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
  {
    version: 2,
    name: 'Interventi e foto',
    // La categoria non ha un CHECK: l'elenco è controllato dal codice (src/domain/service.ts),
    // così una categoria nuova in una v1.x non richiede di ricostruire la tabella.
    sql: `
      CREATE TABLE service_records (
        id TEXT PRIMARY KEY NOT NULL,
        vehicle_id TEXT NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
        date TEXT NOT NULL,
        km INTEGER NOT NULL CHECK (km >= 0),
        category TEXT NOT NULL,
        title TEXT NOT NULL,
        workshop TEXT,
        cost_cents INTEGER CHECK (cost_cents IS NULL OR cost_cents >= 0),
        notes TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX idx_service_records_vehicle_date ON service_records (vehicle_id, date);

      CREATE TABLE attachments (
        id TEXT PRIMARY KEY NOT NULL,
        service_record_id TEXT NOT NULL REFERENCES service_records(id) ON DELETE CASCADE,
        file_name TEXT NOT NULL,
        width INTEGER NOT NULL,
        height INTEGER NOT NULL,
        size_bytes INTEGER NOT NULL,
        position INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX idx_attachments_service_record ON attachments (service_record_id);
    `,
  },
];
