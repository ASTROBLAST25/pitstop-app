/**
 * «Annulla» dopo un'eliminazione (P110): prima di eliminare si fotografano le righe che spariranno
 * (anche quelle tolte a cascata), per rimetterle uguali, con gli stessi id. Nessuna tabella nuova.
 */
import type { BindValue, Db } from './database';

export type DeletedKind = 'intervento' | 'rifornimento' | 'piano' | 'scadenza' | 'lettura' | 'auto';

type Row = Record<string, BindValue>;

export interface Snapshot {
  /** Nell'ordine in cui vanno reinserite: prima la riga principale, poi quelle che la citano. */
  tables: { table: string; rows: Row[] }[];
  /** Riferimenti tra scadenze da rimettere dopo averle reinserite. */
  relink: { id: string; previousId: string }[];
  /** Foto e file allegati, da cancellare dal disco solo se non si annulla. */
  fileNames: string[];
}

const OF_ITS_SERVICES = 'service_record_id IN (SELECT id FROM service_records WHERE vehicle_id = ?)';

const QUERIES: Record<DeletedKind, readonly (readonly [table: string, where: string])[]> = {
  intervento: [
    ['service_records', 'id = ?'],
    ['attachments', 'service_record_id = ?'],
    ['service_documents', 'service_record_id = ?'],
    ['service_record_plans', 'service_record_id = ?'],
    ['odometer_readings', "source = 'intervento' AND source_id = ?"],
  ],
  rifornimento: [
    ['fuel_entries', 'id = ?'],
    ['odometer_readings', "source = 'rifornimento' AND source_id = ?"],
  ],
  piano: [
    ['maintenance_plans', 'id = ?'],
    ['service_record_plans', 'plan_id = ?'],
  ],
  scadenza: [['admin_deadlines', 'id = ?']],
  lettura: [['odometer_readings', "source = 'manuale' AND id = ?"]],
  // L'auto intera: tutto quello che il database toglie a cascata insieme a lei.
  auto: [
    ['vehicles', 'id = ?'],
    ['service_records', 'vehicle_id = ?'],
    ['maintenance_plans', 'vehicle_id = ?'],
    ['admin_deadlines', 'vehicle_id = ?'],
    ['fuel_entries', 'vehicle_id = ?'],
    ['odometer_readings', 'vehicle_id = ?'],
    ['attachments', OF_ITS_SERVICES],
    ['service_documents', OF_ITS_SERVICES],
    ['service_record_plans', OF_ITS_SERVICES],
  ],
};

/** Da chiamare PRIMA di eliminare. */
export async function takeSnapshot(db: Db, kind: DeletedKind, id: string): Promise<Snapshot> {
  const snapshot: Snapshot = { tables: [], relink: [], fileNames: [] };
  for (const [table, where] of QUERIES[kind]) {
    const rows = await db.getAllAsync<Row>(`SELECT * FROM ${table} WHERE ${where}`, [id]);
    snapshot.tables.push({ table, rows });
    if (table === 'attachments' || table === 'service_documents') {
      snapshot.fileNames.push(...rows.map((r) => String(r.file_name)));
    }
    if (table === 'vehicles') {
      snapshot.fileNames.push(...rows.flatMap((r) => (r.photo_file ? [String(r.photo_file)] : [])));
    }
    // Le scadenze si citano tra loro: si reinseriscono senza il riferimento, che torna alla fine.
    if (kind === 'auto' && table === 'admin_deadlines') {
      for (const row of rows) {
        if (row.previous_id === null) continue;
        snapshot.relink.push({ id: String(row.id), previousId: String(row.previous_id) });
        row.previous_id = null;
      }
    }
  }
  if (kind === 'scadenza') {
    const next = await db.getAllAsync<{ id: string }>('SELECT id FROM admin_deadlines WHERE previous_id = ?', [id]);
    snapshot.relink = next.map((r) => ({ id: r.id, previousId: id }));
  }
  return snapshot;
}

/** Più eliminazioni fatte insieme si annullano con un solo «Annulla». */
export function mergeSnapshots(snapshots: readonly Snapshot[]): Snapshot {
  return {
    tables: snapshots.flatMap((s) => s.tables),
    relink: snapshots.flatMap((s) => s.relink),
    fileNames: snapshots.flatMap((s) => s.fileNames),
  };
}

/** Rimette tutto in un colpo solo: se qualcosa non si può rimettere, non cambia niente. */
export async function restoreSnapshot(db: Db, snapshot: Snapshot): Promise<void> {
  await db.transaction(async (tx) => {
    for (const { table, rows } of snapshot.tables) {
      for (const row of rows) {
        const columns = Object.keys(row);
        await tx.runAsync(
          `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`,
          columns.map((c) => row[c]),
        );
      }
    }
    for (const { id, previousId } of snapshot.relink) {
      await tx.runAsync('UPDATE admin_deadlines SET previous_id = ? WHERE id = ?', [previousId, id]);
    }
  });
}

/** Tra i file di un'eliminazione, quelli che nessuna riga usa più. */
export async function unusedFiles(db: Db, fileNames: readonly string[]): Promise<string[]> {
  if (fileNames.length === 0) return [];
  const used = await db.getAllAsync<{ file_name: string }>(
    `SELECT file_name FROM attachments UNION SELECT file_name FROM service_documents
     UNION SELECT photo_file FROM vehicles WHERE photo_file IS NOT NULL`,
  );
  const names = new Set(used.map((r) => r.file_name));
  return fileNames.filter((f) => !names.has(f));
}
