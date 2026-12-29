/**
 * Migrazioni della struttura del database (SPEC.md §5.4).
 *
 * Regole:
 * - non modificare MAI una migrazione già distribuita: aggiungerne una nuova con versione +1;
 * - ogni migrazione gira in una transazione insieme all'aggiornamento di PRAGMA user_version.
 *
 * Versione 1 (fase 1): veicoli, letture del contachilometri, impostazioni.
 * Versione 2 (fase 2): interventi e foto delle fatture.
 * Versione 3 (fase 3): piani di manutenzione, collegamenti intervento-piano, scadenze amministrative.
 * Versione 4 (fase 6): rifornimenti.
 * Versione 5 (v1.1): scadenze del cambio gomme (tipi gomme_invernali e gomme_estive).
 * Versione 6 (v1.1): categorie dell'utente per interventi e piani.
 * Versione 7 (v1.1): colore delle categorie dell'utente; icona, colore e "nascosta" di quelle pronte.
 * Versione 8 (v1.1): "Al tagliando" dei piani; distribuzione e AdBlue del veicolo.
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
  {
    version: 3,
    name: 'Piani di manutenzione e scadenze amministrative',
    // L'indice unico parziale garantisce al massimo UNA scadenza aperta per tipo e veicolo
    // (tranne "altro"): vale per il modello, la procedura guidata, "+ Scadenza" e "Segna come fatta".
    sql: `
      CREATE TABLE maintenance_plans (
        id TEXT PRIMARY KEY NOT NULL,
        vehicle_id TEXT NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        category TEXT NOT NULL,
        interval_km INTEGER CHECK (interval_km IS NULL OR interval_km > 0),
        interval_months INTEGER CHECK (interval_months IS NULL OR interval_months > 0),
        baseline_date TEXT,
        baseline_km INTEGER CHECK (baseline_km IS NULL OR baseline_km >= 0),
        active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
        template_item_key TEXT,
        notes TEXT,
        position INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        CHECK (interval_km IS NOT NULL OR interval_months IS NOT NULL)
      );
      CREATE INDEX idx_maintenance_plans_vehicle ON maintenance_plans (vehicle_id);

      CREATE TABLE service_record_plans (
        service_record_id TEXT NOT NULL REFERENCES service_records(id) ON DELETE CASCADE,
        plan_id TEXT NOT NULL REFERENCES maintenance_plans(id) ON DELETE CASCADE,
        created_at TEXT NOT NULL,
        PRIMARY KEY (service_record_id, plan_id)
      );
      CREATE INDEX idx_service_record_plans_plan ON service_record_plans (plan_id);

      CREATE TABLE admin_deadlines (
        id TEXT PRIMARY KEY NOT NULL,
        vehicle_id TEXT NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
        type TEXT NOT NULL CHECK (type IN ('assicurazione', 'bollo', 'revisione', 'serbatoio_gpl', 'altro')),
        title TEXT,
        due_date TEXT,
        recurrence_months INTEGER CHECK (recurrence_months IS NULL OR recurrence_months > 0),
        is_estimated INTEGER NOT NULL DEFAULT 0 CHECK (is_estimated IN (0, 1)),
        status TEXT NOT NULL DEFAULT 'aperta' CHECK (status IN ('aperta', 'fatta')),
        done_date TEXT,
        amount_cents INTEGER CHECK (amount_cents IS NULL OR amount_cents >= 0),
        previous_id TEXT REFERENCES admin_deadlines(id) ON DELETE SET NULL,
        notes TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        CHECK (type <> 'altro' OR (title IS NOT NULL AND title <> ''))
      );
      CREATE INDEX idx_admin_deadlines_vehicle ON admin_deadlines (vehicle_id, status);
      CREATE UNIQUE INDEX idx_admin_deadlines_one_open ON admin_deadlines (vehicle_id, type)
        WHERE status = 'aperta' AND type <> 'altro';
    `,
  },
  {
    version: 4,
    name: 'Rifornimenti',
    // Litri in centilitri e importo in centesimi: interi, niente arrotondamenti nelle somme (SPEC.md §7.6).
    // La lettura dei km collegata è in odometer_readings (source = 'rifornimento', source_id = id).
    sql: `
      CREATE TABLE fuel_entries (
        id TEXT PRIMARY KEY NOT NULL,
        vehicle_id TEXT NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
        date TEXT NOT NULL,
        km INTEGER NOT NULL CHECK (km >= 0),
        fuel TEXT NOT NULL CHECK (fuel IN ('benzina', 'diesel', 'gpl')),
        liters_cl INTEGER NOT NULL CHECK (liters_cl > 0),
        total_cents INTEGER NOT NULL CHECK (total_cents > 0),
        is_full INTEGER NOT NULL DEFAULT 1 CHECK (is_full IN (0, 1)),
        missed_previous INTEGER NOT NULL DEFAULT 0 CHECK (missed_previous IN (0, 1)),
        station TEXT,
        notes TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX idx_fuel_entries_vehicle ON fuel_entries (vehicle_id, date, km);
    `,
  },
  {
    version: 5,
    name: 'Cambio gomme',
    // SQLite non può cambiare un CHECK: la tabella si ricostruisce con i due tipi nuovi.
    // Ordine pensato per le chiavi esterne attive: prima si rinomina la vecchia (anche il suo
    // riferimento a sé stessa passa al nuovo nome), poi si crea la nuova e si copiano le righe
    // in un'unica istruzione (i previous_id trovano subito le righe a cui puntano), infine si
    // elimina la vecchia. Nessun'altra tabella punta ad admin_deadlines. Gli indici hanno gli
    // stessi nomi di prima, quindi si ricreano dopo aver eliminato la vecchia tabella.
    sql: `
      ALTER TABLE admin_deadlines RENAME TO admin_deadlines_v4;
      CREATE TABLE admin_deadlines (
        id TEXT PRIMARY KEY NOT NULL,
        vehicle_id TEXT NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
        type TEXT NOT NULL CHECK (type IN ('assicurazione', 'bollo', 'revisione', 'serbatoio_gpl', 'gomme_invernali', 'gomme_estive', 'altro')),
        title TEXT,
        due_date TEXT,
        recurrence_months INTEGER CHECK (recurrence_months IS NULL OR recurrence_months > 0),
        is_estimated INTEGER NOT NULL DEFAULT 0 CHECK (is_estimated IN (0, 1)),
        status TEXT NOT NULL DEFAULT 'aperta' CHECK (status IN ('aperta', 'fatta')),
        done_date TEXT,
        amount_cents INTEGER CHECK (amount_cents IS NULL OR amount_cents >= 0),
        previous_id TEXT REFERENCES admin_deadlines(id) ON DELETE SET NULL,
        notes TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        CHECK (type <> 'altro' OR (title IS NOT NULL AND title <> ''))
      );
      INSERT INTO admin_deadlines (id, vehicle_id, type, title, due_date, recurrence_months, is_estimated, status,
        done_date, amount_cents, previous_id, notes, created_at, updated_at)
      SELECT id, vehicle_id, type, title, due_date, recurrence_months, is_estimated, status,
        done_date, amount_cents, previous_id, notes, created_at, updated_at
      FROM admin_deadlines_v4;
      DROP TABLE admin_deadlines_v4;
      CREATE INDEX idx_admin_deadlines_vehicle ON admin_deadlines (vehicle_id, status);
      CREATE UNIQUE INDEX idx_admin_deadlines_one_open ON admin_deadlines (vehicle_id, type)
        WHERE status = 'aperta' AND type <> 'altro';
    `,
  },
  {
    version: 6,
    name: "Categorie dell'utente",
    // Solo una tabella nuova: interventi e piani salvano già la categoria come testo libero.
    // L'id è anche la chiave della categoria (comincia con "c_"). Nessuna chiave esterna verso
    // questa tabella: eliminando una categoria il codice sposta prima interventi e piani in "Altro".
    sql: `
      CREATE TABLE custom_categories (
        id TEXT PRIMARY KEY NOT NULL CHECK (substr(id, 1, 2) = 'c_' AND length(id) > 2),
        name TEXT NOT NULL CHECK (name <> ''),
        icon TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `,
  },
  {
    version: 7,
    name: 'Colori e preferenze delle categorie',
    // Il colore è il nome di uno dei 9 colori dell'app (blue, teal…); NULL = grigio. Nessun CHECK
    // sui valori: uno sconosciuto (per esempio da un backup di una versione futura) si legge come
    // il colore di partenza, come le icone sconosciute. Le categorie già pronte stanno nel codice:
    // qui solo quello che l'utente ha cambiato (icona e colore, NULL = com'erano) e se l'ha
    // nascosta dai moduli. Una tabella e non le impostazioni, perché le modifiche facciano partire
    // il backup automatico (l'impronta dei dati non guarda le impostazioni). "Altro" non si nasconde.
    sql: `
      ALTER TABLE custom_categories ADD COLUMN color TEXT;
      CREATE TABLE builtin_categories (
        key TEXT PRIMARY KEY NOT NULL CHECK (key <> '' AND substr(key, 1, 2) <> 'c_'),
        icon TEXT,
        color TEXT,
        hidden INTEGER NOT NULL DEFAULT 0 CHECK (hidden IN (0, 1)),
        updated_at TEXT NOT NULL,
        CHECK (key <> 'altro' OR hidden = 0)
      );
    `,
  },
  {
    version: 8,
    name: 'Piani del tagliando e parti del veicolo',
    // service_slot: 'tagliando', 'ogni', 'alterno' o 'parte' (domain/standard-plans.ts). NULL =
    // ancora da dedurre: lo fa l'app all'avvio confrontando l'intervallo con quello del tagliando
    // (db/plans.ts, fillMissingServiceSlots), anche per i piani arrivati da un backup vecchio.
    // Nessun CHECK sui valori: uno sconosciuto si legge "a parte". timing_drive: 'cinghia',
    // 'catena' o NULL ("non lo so"). has_adblue conta solo per il diesel.
    sql: `
      ALTER TABLE maintenance_plans ADD COLUMN service_slot TEXT;
      ALTER TABLE vehicles ADD COLUMN timing_drive TEXT;
      ALTER TABLE vehicles ADD COLUMN has_adblue INTEGER NOT NULL DEFAULT 0 CHECK (has_adblue IN (0, 1));
    `,
  },
  {
    version: 9,
    name: 'Via le manutenzioni facoltative mai compilate',
    // v1.1, SPEC P48 (PROGETTO-SCADENZE-09-12-2026): le facoltative (pastiglie, dischi, candele…)
    // non si creano più da sole. Si tolgono quelle senza ultima esecuzione e senza interventi
    // collegati: tornano tra le consigliate di «+ Manutenzione». Quelle con una data o con interventi
    // restano, come tutte quelle create a mano (senza voce) e quelle messe "a ogni tagliando" o "è il
    // tagliando". Le voci sono domain/standard-plans.ts, OPTIONAL_PLAN_KEYS (un test le confronta).
    sql: `
      DELETE FROM maintenance_plans
      WHERE template_item_key IN ('pastiglie', 'dischi', 'liquido-freni', 'candele', 'gpl-fase-liquida', 'valvole',
          'filtro-gasolio', 'candelette', 'liquido-refrigerante', 'punterie')
        AND baseline_date IS NULL
        AND (service_slot IS NULL OR service_slot NOT IN ('tagliando', 'ogni'))
        AND id NOT IN (SELECT plan_id FROM service_record_plans);
    `,
  },
  {
    version: 10,
    name: "I lavori a ogni tagliando prendono l'intervallo del tagliando",
    // v1.1, SPEC P50: "Sistema il tagliando" non c'è più, i lavori "a ogni tagliando" seguono da
    // soli l'intervallo del tagliando dell'auto. Una volta per tutte le auto; le date non cambiano.
    // Stessa regola di db/plans.ts, SYNC_EVERY_TIME_SQL (un test le confronta).
    sql: `
      UPDATE maintenance_plans SET
        interval_km = CASE
          WHEN baseline_date IS NOT NULL AND baseline_km IS NULL
            AND id NOT IN (SELECT plan_id FROM service_record_plans) THEN interval_km
          ELSE (SELECT t.interval_km FROM maintenance_plans t
            WHERE t.vehicle_id = maintenance_plans.vehicle_id AND t.service_slot = 'tagliando' AND t.active = 1
            ORDER BY t.position, t.created_at LIMIT 1) END,
        interval_months = (SELECT t.interval_months FROM maintenance_plans t
          WHERE t.vehicle_id = maintenance_plans.vehicle_id AND t.service_slot = 'tagliando' AND t.active = 1
          ORDER BY t.position, t.created_at LIMIT 1)
      WHERE service_slot = 'ogni'
        AND EXISTS (SELECT 1 FROM maintenance_plans t
          WHERE t.vehicle_id = maintenance_plans.vehicle_id AND t.service_slot = 'tagliando' AND t.active = 1);
    `,
  },
  {
    version: 11,
    name: "Ogni lavoro ha la sua icona",
    // v1.1, PROGETTO-LAVORI-10-12-2026: il colore lo dà il gruppo (la categoria), l'icona è di ogni
    // lavoro (piano). NULL = l'icona di partenza (quella della sua voce consigliata, se no quella del
    // gruppo). Nessun CHECK: un'icona sconosciuta (per esempio da un backup di una versione futura)
    // si legge come quella di partenza. Prima un'icona scelta per il gruppo valeva anche per i suoi
    // lavori: la si copia nei lavori, così a vista non cambia niente.
    sql: `
      ALTER TABLE maintenance_plans ADD COLUMN icon TEXT;
      UPDATE maintenance_plans SET icon = (SELECT c.icon FROM custom_categories c WHERE c.id = maintenance_plans.category)
        WHERE category IN (SELECT id FROM custom_categories);
      UPDATE maintenance_plans SET icon = (SELECT b.icon FROM builtin_categories b WHERE b.key = maintenance_plans.category)
        WHERE category IN (SELECT key FROM builtin_categories WHERE icon IS NOT NULL);
    `,
  },
  {
    version: 12,
    name: "Foto dell'auto",
    // v1.4, SPEC.md P62: il nome del file della foto dell'auto, nella cartella allegati/ come le foto
    // degli interventi (così va nel backup). NULL = nessuna foto: si vede l'icona dell'auto.
    sql: `
      ALTER TABLE vehicles ADD COLUMN photo_file TEXT;
    `,
  },
  {
    version: 13,
    name: 'Gruppi «Motore» e «Clima e abitacolo»',
    // v1.5, SPEC.md P73 (scelte dell'utente del 15/12/2026): «Olio e filtri» si chiama «Motore» (solo
    // nel codice: la chiave olio_filtri resta). Tre lavori già pronti cambiano gruppo, solo se sono
    // ancora nel gruppo di partenza (quelli spostati dall'utente con «Sposta» restano dove sono):
    // filtro abitacolo → «Clima e abitacolo»; controllo valvole (anche «punterie» dei vecchi modelli)
    // e liquido refrigerante → «Motore». Li seguono gli interventi collegati solo a quei lavori e
    // ancora nel gruppo di partenza. Vale anche per i backup vecchi, che passano dalle migrazioni.
    sql: `
      UPDATE maintenance_plans SET category = 'clima_abitacolo'
        WHERE template_item_key = 'filtro-abitacolo' AND category = 'olio_filtri';
      UPDATE maintenance_plans SET category = 'olio_filtri'
        WHERE template_item_key IN ('valvole', 'punterie') AND category = 'tagliando';
      UPDATE maintenance_plans SET category = 'olio_filtri'
        WHERE template_item_key = 'liquido-refrigerante' AND category = 'altro';
      UPDATE service_records SET category = 'clima_abitacolo'
        WHERE category = 'olio_filtri'
          AND EXISTS (SELECT 1 FROM service_record_plans l WHERE l.service_record_id = service_records.id)
          AND NOT EXISTS (SELECT 1 FROM service_record_plans l JOIN maintenance_plans p ON p.id = l.plan_id
            WHERE l.service_record_id = service_records.id
              AND NOT (p.template_item_key = 'filtro-abitacolo' AND p.category = 'clima_abitacolo'));
      UPDATE service_records SET category = 'olio_filtri'
        WHERE category IN ('tagliando', 'altro')
          AND EXISTS (SELECT 1 FROM service_record_plans l WHERE l.service_record_id = service_records.id)
          AND NOT EXISTS (SELECT 1 FROM service_record_plans l JOIN maintenance_plans p ON p.id = l.plan_id
            WHERE l.service_record_id = service_records.id
              AND NOT (p.category = 'olio_filtri' AND (
                (p.template_item_key IN ('valvole', 'punterie') AND service_records.category = 'tagliando')
                OR (p.template_item_key = 'liquido-refrigerante' AND service_records.category = 'altro'))));
    `,
  },
  {
    version: 14,
    name: 'File allegati agli interventi',
    // v1.5, SPEC.md P74: PDF e immagini (JPEG, PNG) fino a 10 MB, al massimo 10 per intervento.
    // Una tabella a parte e non "attachments", che è fatta per le foto (larghezza, altezza, miniature).
    // Il file sta in allegati/ come le foto, con un nome scelto dall'app (così va nel backup);
    // display_name è il nome originale, solo da mostrare.
    sql: `
      CREATE TABLE service_documents (
        id TEXT PRIMARY KEY NOT NULL,
        service_record_id TEXT NOT NULL REFERENCES service_records(id) ON DELETE CASCADE,
        file_name TEXT NOT NULL,
        display_name TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        size_bytes INTEGER NOT NULL CHECK (size_bytes >= 0),
        position INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX idx_service_documents_service_record ON service_documents (service_record_id);
    `,
  },
  {
    version: 15,
    name: "Km confermati dall'utente",
    // v1.6, SPEC.md P86 (scelta dell'utente del 22/12/2026): 1 = a «Sei sicuro dei km?» l'utente ha
    // risposto «Sì, sono giusti». Lo Storico dei km non segna quel salto «Da controllare» e lo conta.
    // Le letture già salvate restano a 0: la loro conferma non era stata registrata.
    sql: `
      ALTER TABLE odometer_readings ADD COLUMN confirmed INTEGER NOT NULL DEFAULT 0 CHECK (confirmed IN (0, 1));
    `,
  },
  {
    version: 16,
    name: 'Cinghia, candele e candelette in «Motore»',
    // SPEC.md §4.2 (scelte dell'utente del 26/12/2026): i gruppi «Candele» e «Distribuzione e cinghie»
    // non ci sono più, tutto quello che contengono passa in «Motore» (chiave olio_filtri), anche i
    // lavori creati a mano. Quelli senza voce consigliata né icona propria prendevano l'icona del
    // gruppo: prima la si copia nel lavoro, così a vista cambia solo il colore. Le candelette passano
    // solo se sono ancora in «Impianto diesel» (se l'utente le ha spostate restano dove sono); le
    // seguono gli interventi collegati solo a loro. Vale anche per i backup vecchi.
    sql: `
      UPDATE maintenance_plans SET icon = COALESCE(
          (SELECT b.icon FROM builtin_categories b WHERE b.key = maintenance_plans.category),
          CASE category WHEN 'candele' THEN 'bolt' ELSE 'settings' END)
        WHERE category IN ('candele', 'distribuzione') AND template_item_key IS NULL AND icon IS NULL;
      UPDATE maintenance_plans SET category = 'olio_filtri' WHERE category IN ('candele', 'distribuzione');
      UPDATE service_records SET category = 'olio_filtri' WHERE category IN ('candele', 'distribuzione');
      DELETE FROM builtin_categories WHERE key IN ('candele', 'distribuzione');
      UPDATE maintenance_plans SET category = 'olio_filtri'
        WHERE template_item_key = 'candelette' AND category = 'impianto_diesel';
      UPDATE service_records SET category = 'olio_filtri'
        WHERE category = 'impianto_diesel'
          AND EXISTS (SELECT 1 FROM service_record_plans l WHERE l.service_record_id = service_records.id)
          AND NOT EXISTS (SELECT 1 FROM service_record_plans l JOIN maintenance_plans p ON p.id = l.plan_id
            WHERE l.service_record_id = service_records.id
              AND NOT (p.template_item_key IS 'candelette' AND p.category = 'olio_filtri'));
    `,
  },
  {
    version: 17,
    name: 'Icona scelta per scadenze e interventi',
    // SPEC.md P122 (scelta dell'utente del 29/12/2026): «Cambia icona» nelle scadenze «Altro» e negli
    // interventi con «Altro lavoro». NULL = come prima: il calendario per le scadenze, l'icona del
    // gruppo per gli interventi. Le righe già salvate restano a NULL.
    sql: `
      ALTER TABLE admin_deadlines ADD COLUMN icon TEXT;
      ALTER TABLE service_records ADD COLUMN icon TEXT;
    `,
  },
  {
    version: 18,
    name: "Scheda tecnica dell'auto",
    // SPEC.md P124 (scelte dell'utente del 29/12/2026): gomme, olio, batteria, lampadine… in un testo
    // JSON (domain/vehicle-specs.ts). NULL = scheda vuota, come per le auto già salvate.
    sql: `
      ALTER TABLE vehicles ADD COLUMN specs TEXT;
    `,
  },
];
