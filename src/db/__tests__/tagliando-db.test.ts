/**
 * Test: il tagliando come gruppo dal database (v1.1, SPEC.md §5.7, §6.2 S1 e S5, §7.5, §9.7):
 * scadenze raggruppate, notifiche, widget e "Sistema il tagliando".
 */
import { planNotifications } from '@/domain/notifications';
import type { PlanInput } from '@/domain/plan';
import { proposePlans, type ServiceSlot } from '@/domain/standard-plans';
import type { VehicleInput } from '@/domain/vehicle';
import { loadWidgetModel } from '@/widget/model';
import { createTestDb } from '@/test-utils/node-db';

import { prepareDatabase, type Db } from '../database';
import { loadVehicleDues } from '../dues';
import { loadNotificationVehicles } from '../notification-data';
import { applyTagliandoFixes, createPlan, listPlans, setPlanBaseline, setPlanServiceSlot, setTagliandoBaseline } from '../plans';
import { setSetting, SETTING_KEYS } from '../settings';
import { isTagliandoReviewed, loadTagliandoFixes, markTagliandoReviewed } from '../tagliando';
import { createVehicle, getVehicle } from '../vehicles';

jest.mock('../ids', () => {
  let counter = 0;
  return { newId: () => `id-${++counter}` };
});

const TODAY = '2026-12-07';
const NOW = new Date(2026, 11, 7, 10, 30);

const CAR: VehicleInput = {
  name: 'Punto',
  make: 'Fiat',
  model: 'Grande Punto',
  year: 2011,
  fuelType: 'benzina_gpl',
  timingDrive: null,
  hasAdblue: false,
  plate: null,
  registrationDate: '2011-03-15',
  notes: null,
};

async function freshDb(): Promise<Db> {
  const db = createTestDb();
  await prepareDatabase(db);
  return db;
}

const plan = (name: string, category: PlanInput['category'], slot: ServiceSlot, months: number, base: string | null): PlanInput => ({
  name,
  category,
  intervalKm: null,
  intervalMonths: months,
  baselineDate: base,
  baselineKm: null,
  serviceSlot: slot,
  notes: null,
});

describe('tagliando dal database', () => {
  it('auto creata con i piani proposti: "Sistema il tagliando" già visto e niente da proporre', async () => {
    const db = await freshDb();
    const keys = proposePlans('benzina_gpl', { timingDrive: null, hasAdblue: false }).map((p) => p.key);
    const id = await createVehicle(db, CAR, { initialKm: 193_000, today: TODAY, planKeys: keys });
    expect(await isTagliandoReviewed(db, id)).toBe(true);
    const fixes = await loadTagliandoFixes(db, (await getVehicle(db, id))!);
    expect(fixes).toEqual({ changes: [], additions: [] });
    // I freni nuovi ci sono, nel tagliando.
    const plans = await listPlans(db, id);
    expect(plans.filter((p) => p.category === 'freni').map((p) => [p.templateItemKey, p.serviceSlot])).toEqual([
      ['controllo-freni', 'ogni'],
      ['pastiglie', 'alterno'],
      ['dischi', 'alterno'],
      ['liquido-freni', 'alterno'],
    ]);
  });

  it('Home, widget e notifiche: il tagliando è una voce sola con lo stato del piano messo peggio', async () => {
    const db = await freshDb();
    const id = await createVehicle(db, CAR, { initialKm: 193_000, today: TODAY, planKeys: null });
    await setSetting(db, SETTING_KEYS.selectedVehicleId, id);
    await createPlan(db, id, plan('Tagliando: controlli generali', 'tagliando', 'tagliando', 12, '2026-03-01'));
    await createPlan(db, id, plan('Olio motore e filtro olio', 'olio_filtri', 'ogni', 12, '2026-03-01'));
    await createPlan(db, id, plan('Filtro aria', 'olio_filtri', 'alterno', 24, '2024-11-01')); // scaduto il 01/11/2026
    await createPlan(db, id, plan('Cinghia', 'distribuzione', 'parte', 72, '2024-01-01'));

    const dues = await loadVehicleDues(db, id, TODAY);
    expect(dues.tagliando?.members.map((m) => m.plan.name)).toEqual(['Filtro aria', 'Olio motore e filtro olio']);
    expect(dues.otherPlans.map((m) => m.plan.name)).toEqual(['Cinghia']);
    const tagliandoDue = dues.next.find((d) => d.kind === 'tagliando');
    expect(tagliandoDue?.status).toBe('scaduto');
    expect(dues.next.filter((d) => d.kind === 'piano').map((d) => (d.kind === 'piano' ? d.plan.name : ''))).toEqual(['Cinghia']);
    expect(dues.urgentCount).toBe(1);

    const widget = await loadWidgetModel(db, TODAY);
    expect(widget.kind === 'vehicle' && widget.rows[0]).toMatchObject({ kind: 'tagliando', title: 'Tagliando', status: 'scaduto' });
    expect(widget.kind === 'vehicle' && widget.rows[0].summary).toMatch(/^Filtro aria: /);

    const lines = planNotifications(await loadNotificationVehicles(db), NOW).flatMap((n) => n.lines);
    expect(lines.some((l) => l.startsWith('Punto · Tagliando: Filtro aria scaduto'))).toBe(true);
    expect(lines.some((l) => l.startsWith('Punto · Tagliando tra 30 giorni'))).toBe(true);
    expect(lines.some((l) => l.includes('Olio'))).toBe(false);
  });

  it('togliendo un piano dal tagliando va in "Altra manutenzione"; senza tagliando nessun gruppo', async () => {
    const db = await freshDb();
    const id = await createVehicle(db, CAR, { initialKm: 193_000, today: TODAY, planKeys: null });
    const t = await createPlan(db, id, plan('Tagliando', 'tagliando', 'tagliando', 12, '2026-03-01'));
    const olio = await createPlan(db, id, plan('Olio', 'olio_filtri', 'ogni', 12, '2026-03-01'));
    await setPlanServiceSlot(db, olio, 'parte');
    expect((await loadVehicleDues(db, id, TODAY)).otherPlans.map((d) => d.id)).toEqual([olio]);
    await setPlanServiceSlot(db, t, 'parte');
    const dues = await loadVehicleDues(db, id, TODAY);
    expect(dues.tagliando).toBeNull();
    expect(dues.next.every((d) => d.kind !== 'tagliando')).toBe(true);
  });

  it('Sistema il tagliando: modifiche e aggiunte applicate insieme; i piani aggiunti sono da completare', async () => {
    const db = await freshDb();
    const id = await createVehicle(db, CAR, { initialKm: 193_000, today: TODAY, planKeys: null });
    expect(await isTagliandoReviewed(db, id)).toBe(false);
    await createPlan(db, id, { ...plan('Tagliando', 'tagliando', 'tagliando', 12, '2026-03-01'), intervalKm: 15000 });
    const olio = await createPlan(db, id, { ...plan('Olio', 'olio_filtri', 'alterno', 24, '2025-03-01'), intervalKm: 30000 });
    // createPlan non salva la voce di provenienza: la si mette come farebbe un vecchio modello.
    await db.runAsync("UPDATE maintenance_plans SET template_item_key = 'olio' WHERE id = ?", [olio]);
    await setPlanBaseline(db, olio, { date: '2025-03-01', km: 180_000 });

    const fixes = await loadTagliandoFixes(db, (await getVehicle(db, id))!);
    expect(fixes.changes.map((c) => c.planId)).toEqual([olio]);
    const keep = fixes.additions.filter((a) => a.key !== 'controllo-freni');
    expect(await applyTagliandoFixes(db, id, fixes.changes, keep)).toBe(keep.length);
    await markTagliandoReviewed(db, id);

    const plans = await listPlans(db, id);
    expect(plans.find((p) => p.id === olio)).toMatchObject({ serviceSlot: 'ogni', intervalKm: 15000, intervalMonths: 12, baselineDate: '2025-03-01' });
    expect(plans.some((p) => p.templateItemKey === 'controllo-freni')).toBe(false);
    const added = plans.filter((p) => keep.some((k) => k.key === p.templateItemKey));
    expect(added.length).toBe(keep.length);
    expect(added.every((p) => p.baselineDate === null)).toBe(true);
    expect(await isTagliandoReviewed(db, id)).toBe(true);
    // Resta solo l'aggiunta scartata.
    const again = await loadTagliandoFixes(db, (await getVehicle(db, id))!);
    expect(again.changes).toEqual([]);
    expect(again.additions.map((a) => a.key)).toEqual(['controllo-freni']);
  });
});

describe('procedura guidata: il tagliando dà la data ai suoi piani (v1.1)', () => {
  it('stessa data per tutti; i km solo ai piani a km; gli altri piani non cambiano', async () => {
    const db = await freshDb();
    const id = await createVehicle(db, CAR, { initialKm: 193_000, today: TODAY, planKeys: null });
    const t = await createPlan(db, id, { ...plan('Tagliando', 'tagliando', 'tagliando', 12, null), intervalKm: 15000 });
    const olio = await createPlan(db, id, { ...plan('Olio', 'olio_filtri', 'ogni', 12, null), intervalKm: 15000 });
    const liquido = await createPlan(db, id, plan('Liquido', 'freni', 'ogni', 24, null));
    const pastiglie = await createPlan(db, id, { ...plan('Pastiglie', 'freni', 'alterno', 0, null), intervalMonths: null, intervalKm: 30000 });

    await setTagliandoBaseline(
      db,
      t,
      [
        { id: olio, intervalKm: 15000 },
        { id: liquido, intervalKm: null },
      ],
      { date: '2026-05-12', km: 185_000 },
    );

    const byId = new Map((await listPlans(db, id)).map((p) => [p.id, p]));
    expect(byId.get(t)).toMatchObject({ baselineDate: '2026-05-12', baselineKm: 185_000 });
    expect(byId.get(olio)).toMatchObject({ baselineDate: '2026-05-12', baselineKm: 185_000 });
    expect(byId.get(liquido)).toMatchObject({ baselineDate: '2026-05-12', baselineKm: null });
    expect(byId.get(pastiglie)).toMatchObject({ baselineDate: null, baselineKm: null });

    const dues = await loadVehicleDues(db, id, TODAY);
    const pending = dues.plans.filter((d) => d.status === 'da_completare').map((d) => d.plan.id);
    expect(pending).toEqual([pastiglie]);
  });
});
