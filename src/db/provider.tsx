/**
 * Apre il database all'avvio, applica le migrazioni e lo rende disponibile a tutta l'app
 * tramite useDb().
 *
 * Prima di migrare un database che contiene già dati, ne fa una copia di sicurezza
 * nella cartella dei database dell'app (SPEC.md §5.4); si tengono le ultime 3.
 *
 * Poi elimina le righe orfane lasciate dalle versioni precedenti (src/db/integrity.ts) e,
 * se un ripristino si era interrotto, rimette i dati di prima (SPEC.md §9.2),
 * prima che il resto dell'app legga qualcosa.
 */
import * as SplashScreen from 'expo-splash-screen';
import {
  backupDatabaseAsync,
  deleteDatabaseAsync,
  openDatabaseAsync,
  SQLiteProvider,
  useSQLiteContext,
  type SQLiteDatabase,
} from 'expo-sqlite';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { View } from 'react-native';

import { recoverInterruptedRestore } from '@/backup/device-files';
import { AppText } from '@/components/ui';
import { deletePhotoFiles } from '@/storage/photos';
import { SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

import { DATABASE_NAME, prepareDatabase, wrapExpoDatabase, type Db } from './database';
import { repairOrphans } from './integrity';

/** Esportato solo per il tutorial, che mostra le schede con il database di esempio (components/tour-example.tsx). */
export const DbContext = createContext<Db | null>(null);

let startupNotice: string | null = null;

/** Messaggio da mostrare una volta all'avvio (es. ripristino interrotto e annullato), poi null. */
export function takeStartupNotice(): string | null {
  const notice = startupNotice;
  startupNotice = null;
  return notice;
}

async function initDatabase(database: SQLiteDatabase): Promise<void> {
  const db = wrapExpoDatabase(database);
  await prepareDatabase(db, (from) => backupBeforeMigration(database, from));
  const repair = await repairOrphans(db);
  if (repair.photoFiles.length > 0) deletePhotoFiles(repair.photoFiles);
  if (__DEV__) await logForeignKeys(db, repair.fixed);
  startupNotice = await recoverInterruptedRestore(db);
}

/** Solo in sviluppo: conferma nei log di Metro che le transazioni hanno le chiavi esterne attive. */
async function logForeignKeys(db: Db, fixed: number): Promise<void> {
  let enabled: number | undefined;
  await db.transaction(async (tx) => {
    enabled = (await tx.getFirstAsync<{ foreign_keys: number }>('PRAGMA foreign_keys'))?.foreign_keys;
  });
  console.log(`[db] chiavi esterne nelle transazioni: ${enabled === 1 ? 'attive' : 'SPENTE'}; righe orfane sistemate: ${fixed}`);
}

const KEEP_PRE_MIGRATION_COPIES = 3;

async function backupBeforeMigration(source: SQLiteDatabase, fromVersion: number): Promise<void> {
  const copy = await openDatabaseAsync(`garage-prima-migrazione-v${fromVersion}.db`);
  try {
    await backupDatabaseAsync({ sourceDatabase: source, destDatabase: copy });
  } finally {
    await copy.closeAsync();
  }
  const tooOld = fromVersion - KEEP_PRE_MIGRATION_COPIES;
  if (tooOld > 0) {
    await deleteDatabaseAsync(`garage-prima-migrazione-v${tooOld}.db`).catch(() => undefined);
  }
}

export function DatabaseProvider({ children }: { children: ReactNode }) {
  const [error, setError] = useState<Error | null>(null);

  if (error) return <DatabaseError error={error} />;

  return (
    <SQLiteProvider
      databaseName={DATABASE_NAME}
      onInit={initDatabase}
      onError={setError}>
      <DbBridge>{children}</DbBridge>
    </SQLiteProvider>
  );
}

function DbBridge({ children }: { children: ReactNode }) {
  const database = useSQLiteContext();
  const db = useMemo(() => wrapExpoDatabase(database), [database]);
  return <DbContext.Provider value={db}>{children}</DbContext.Provider>;
}

export function useDb(): Db {
  const db = useContext(DbContext);
  if (!db) throw new Error('useDb() va usato dentro <DatabaseProvider>');
  return db;
}

function DatabaseError({ error }: { error: Error }) {
  const palette = usePalette();
  useEffect(() => {
    SplashScreen.hideAsync();
  }, []);
  return (
    <View style={{ flex: 1, justifyContent: 'center', padding: SPACING.xl, gap: SPACING.md, backgroundColor: palette.background }}>
      <AppText variant="title">Impossibile aprire i dati</AppText>
      <AppText>{error.message}</AppText>
      <AppText variant="caption">I tuoi dati non sono stati modificati. Prova a chiudere e riaprire l&apos;app.</AppText>
    </View>
  );
}
