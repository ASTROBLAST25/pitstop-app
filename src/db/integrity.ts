/**
 * Pulizia dei dati "orfani" (SPEC.md §5.1).
 *
 * Fino alla fase 5 le transazioni sul telefono giravano con le chiavi esterne spente: eliminando
 * un veicolo o un intervento, le righe collegate (km, interventi, piani, scadenze, foto) potevano
 * restare nel database, invisibili nell'app. All'avvio si eliminano qui, come avrebbe fatto
 * la cancellazione a cascata; con le chiavi esterne attive non se ne creano di nuove.
 *
 * Serve anche al backup: un backup con righe orfane verrebbe rifiutato dal ripristino.
 *
 * In più si tolgono le letture dei km collegate a un intervento o a un rifornimento che non esiste
 * più: il collegamento (source_id) non è una chiave esterna, quindi il database non lo controlla.
 */
import type { Db } from './database';

export interface OrphanRepair {
  /** Righe eliminate o corrette. */
  fixed: number;
  /** File delle foto delle righe eliminate, da cancellare dal disco. */
  photoFiles: string[];
}

interface Violation {
  table: string;
  rowid: number | null;
  fkid: number;
}

interface ForeignKey {
  id: number;
  from: string;
  on_delete: string;
}

/** Foto e file allegati (v1.5, P74) il cui intervento, o il cui veicolo, non esiste più. */
async function orphanPhotoFiles(db: Db): Promise<string[]> {
  const rows = await db.getAllAsync<{ file_name: string }>(
    `SELECT a.file_name FROM attachments a
       LEFT JOIN service_records s ON s.id = a.service_record_id
       LEFT JOIN vehicles v ON v.id = s.vehicle_id
     WHERE v.id IS NULL
     UNION ALL
     SELECT d.file_name FROM service_documents d
       LEFT JOIN service_records s ON s.id = d.service_record_id
       LEFT JOIN vehicles v ON v.id = s.vehicle_id
     WHERE v.id IS NULL`,
  );
  return rows.map((r) => r.file_name);
}

/**
 * Elimina le righe che puntano a qualcosa che non esiste più (o svuota il riferimento,
 * se la regola è ON DELETE SET NULL). Va chiamata con le chiavi esterne attive, così
 * eliminando una riga orfana sparisce anche quello che dipende da lei.
 */
export async function repairOrphans(db: Db): Promise<OrphanRepair> {
  const linked = await db.runAsync(
    `DELETE FROM odometer_readings
     WHERE (source = 'intervento' AND source_id NOT IN (SELECT id FROM service_records))
        OR (source = 'rifornimento' AND source_id NOT IN (SELECT id FROM fuel_entries))`,
  );
  let fixed = linked.changes;

  const first = await db.getAllAsync<Violation>('PRAGMA foreign_key_check');
  if (first.length === 0) return { fixed, photoFiles: [] };

  const photoFiles = await orphanPhotoFiles(db);
  const keys = new Map<string, ForeignKey[]>();
  let violations = first;

  // Di solito basta un giro; qualche giro in più copre catene di riferimenti.
  for (let round = 0; round < 10 && violations.length > 0; round++) {
    for (const v of violations) {
      if (v.rowid === null) continue;
      if (!keys.has(v.table)) {
        keys.set(v.table, await db.getAllAsync<ForeignKey>(`PRAGMA foreign_key_list("${v.table}")`));
      }
      const key = keys.get(v.table)?.find((k) => k.id === v.fkid);
      const result =
        key?.on_delete === 'SET NULL'
          ? await db.runAsync(`UPDATE "${v.table}" SET "${key.from}" = NULL WHERE rowid = ?`, [v.rowid])
          : await db.runAsync(`DELETE FROM "${v.table}" WHERE rowid = ?`, [v.rowid]);
      fixed += result.changes;
    }
    violations = await db.getAllAsync<Violation>('PRAGMA foreign_key_check');
  }

  // Per prudenza si cancellano solo i file che nessuna foto e nessun file allegato rimasti usano più.
  const used = new Set(
    (
      await db.getAllAsync<{ file_name: string }>('SELECT file_name FROM attachments UNION SELECT file_name FROM service_documents')
    ).map((r) => r.file_name),
  );
  return { fixed, photoFiles: photoFiles.filter((name) => !used.has(name)) };
}
