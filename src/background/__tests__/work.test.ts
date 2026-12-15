/**
 * Test: lavoro ad app chiusa (v1.5, SPEC.md P75), con il telefono simulato.
 * - Non fa niente senza database, con un ripristino a metà, con un database di un'altra versione o
 *   prima della fine del primo avvio.
 * - Notifica di nuova versione: un controllo di GitHub al giorno, una notifica per versione, niente
 *   notifica per la versione rimandata con «Non ora» o con le notifiche spente; nell'app di prova
 *   niente GitHub. Non tocca il controllo fatto all'apertura (updateLastCheck).
 * - Backup: sempre chiesto (le regole le decide maybeAutoBackup); i suoi errori restano dentro.
 */
import { LATEST_SCHEMA_VERSION } from '@/backup/data';
import { prepareDatabase, type Db } from '@/db/database';
import { getSetting, setSetting, SETTING_KEYS } from '@/db/settings';
import { shouldNotifyUpdate, type LatestRelease } from '@/domain/update';
import { createTestDb } from '@/test-utils/node-db';

import { runBackgroundWork, type BackgroundDeps } from '../work';

const RELEASE: LatestRelease = {
  version: '1.5.0',
  apkUrl: 'https://github.com/ASTROBLAST25/pitstop-app/releases/download/v1.5/PitStop-v1.5.apk',
  apkBytes: 40_000_000,
  notes: ['Novità'],
};

async function readyDb(): Promise<Db> {
  const db = createTestDb();
  await prepareDatabase(db);
  await setSetting(db, SETTING_KEYS.onboardingDone, true);
  return db;
}

function deps(db: Db, change: Partial<BackgroundDeps> = {}) {
  const notified: LatestRelease[] = [];
  const closed = { count: 0 };
  const backups = { count: 0 };
  const value: BackgroundDeps = {
    databaseExists: () => true,
    restoreInProgress: () => false,
    openDatabase: async () => ({ db, close: async () => void closed.count++ }),
    latestSchemaVersion: LATEST_SCHEMA_VERSION,
    isDev: false,
    currentVersion: () => '1.4.0',
    today: () => '2026-12-15',
    fetchLatestRelease: async () => RELEASE,
    notificationsAllowed: async () => true,
    notifyUpdate: async (release) => void notified.push(release),
    autoBackup: async () => {
      backups.count++;
      return true;
    },
    ...change,
  };
  return { value, notified, closed, backups };
}

describe('quando non fa niente', () => {
  it('app mai aperta, ripristino a metà: non apre nemmeno il database', async () => {
    const db = await readyDb();
    const none = deps(db, { databaseExists: () => false });
    expect(await runBackgroundWork(none.value)).toEqual({ ran: false, reason: 'nessun_database' });
    const restoring = deps(db, { restoreInProgress: () => true });
    expect(await runBackgroundWork(restoring.value)).toEqual({ ran: false, reason: 'ripristino' });
    expect(none.closed.count + restoring.closed.count).toBe(0);
  });

  it('database di un’altra versione (app aggiornata e non ancora aperta) o primo avvio non finito', async () => {
    const db = await readyDb();
    const other = deps(db, { latestSchemaVersion: LATEST_SCHEMA_VERSION + 1 });
    expect(await runBackgroundWork(other.value)).toEqual({ ran: false, reason: 'versione_diversa' });
    expect(other.closed.count).toBe(1);
    const fresh = createTestDb();
    await prepareDatabase(fresh);
    const first = deps(fresh);
    expect(await runBackgroundWork(first.value)).toEqual({ ran: false, reason: 'primo_avvio' });
    expect(first.backups.count + first.notified.length).toBe(0);
  });

  it('un errore nell’apertura del database resta dentro', async () => {
    const db = await readyDb();
    const broken = deps(db, { openDatabase: async () => Promise.reject(new Error('rotto')) });
    expect(await runBackgroundWork(broken.value)).toEqual({ ran: false, reason: 'errore' });
  });
});

describe('notifica di nuova versione', () => {
  it('una volta per versione, un controllo al giorno; il controllo dell’apertura resta com’era', async () => {
    const db = await readyDb();
    const d = deps(db);
    expect(await runBackgroundWork(d.value)).toEqual({ ran: true, update: 'notificata', backup: true });
    expect(d.notified).toEqual([RELEASE]);
    expect(await getSetting(db, SETTING_KEYS.updateNotified)).toBe('1.5.0');
    expect(await getSetting(db, SETTING_KEYS.updateBackgroundCheck)).toBe('2026-12-15');
    expect(await getSetting(db, SETTING_KEYS.updateLastCheck)).toBeNull();
    // Lo stesso giorno non si richiede a GitHub.
    let asked = 0;
    const again = deps(db, { fetchLatestRelease: async () => (asked++, RELEASE) });
    expect((await runBackgroundWork(again.value)).ran && asked).toBe(0);
    // Il giorno dopo si chiede, ma la 1.5 è già stata annunciata.
    const tomorrow = deps(db, { today: () => '2026-12-16' });
    expect(await runBackgroundWork(tomorrow.value)).toMatchObject({ update: 'nessuna_novita' });
    expect(tomorrow.notified).toEqual([]);
  });

  it('niente notifica per la versione rimandata, con le notifiche spente, senza novità o nell’app di prova', async () => {
    const snoozed = await readyDb();
    await setSetting(snoozed, SETTING_KEYS.updateSnooze, { version: '1.5.0', until: '2026-12-22' });
    expect(await runBackgroundWork(deps(snoozed).value)).toMatchObject({ update: 'nessuna_novita' });

    const off = await readyDb();
    const offDeps = deps(off, { notificationsAllowed: async () => false });
    expect(await runBackgroundWork(offDeps.value)).toMatchObject({ update: 'notifiche_spente' });
    expect(await getSetting(off, SETTING_KEYS.updateNotified)).toBeNull();

    const same = await readyDb();
    expect(await runBackgroundWork(deps(same, { currentVersion: () => '1.5.0' }).value)).toMatchObject({ update: 'nessuna_novita' });

    const dev = await readyDb();
    const devDeps = deps(dev, { isDev: true });
    expect(await runBackgroundWork(devDeps.value)).toMatchObject({ update: 'non_controllato', backup: true });
  });

  it('senza internet si riprova un’altra volta; il backup si prova lo stesso', async () => {
    const db = await readyDb();
    const d = deps(db, { fetchLatestRelease: async () => Promise.reject(new Error('offline')) });
    expect(await runBackgroundWork(d.value)).toEqual({ ran: true, update: 'errore', backup: true });
    expect(await getSetting(db, SETTING_KEYS.updateBackgroundCheck)).toBeNull();
  });

  it('regola: più nuova, non già annunciata, non rimandata', () => {
    expect(shouldNotifyUpdate(RELEASE, '1.4.0', null, null)).toBe(true);
    expect(shouldNotifyUpdate(RELEASE, '1.5.0', null, null)).toBe(false);
    expect(shouldNotifyUpdate(RELEASE, '1.4.0', null, '1.5.0')).toBe(false);
    expect(shouldNotifyUpdate(RELEASE, '1.4.0', { version: '1.5.0', until: '2026-12-22' }, null)).toBe(false);
    // Rimandata un'altra versione, o già annunciata una vecchia: la 1.5 sì.
    expect(shouldNotifyUpdate(RELEASE, '1.4.0', { version: '1.4.1', until: '2026-12-22' }, '1.4.1')).toBe(true);
    expect(shouldNotifyUpdate(null, '1.4.0', null, null)).toBe(false);
  });
});

describe('backup', () => {
  it('un errore del backup resta dentro', async () => {
    const db = await readyDb();
    const d = deps(db, { autoBackup: async () => Promise.reject(new Error('Drive')) });
    expect(await runBackgroundWork(d.value)).toEqual({ ran: true, update: 'notificata', backup: false });
    expect(d.closed.count).toBe(1);
  });
});
