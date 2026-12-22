/**
 * L'auto finta del tutorial (v1.6, SPEC.md P85). Si scrive solo in un database in memoria
 * (openMemoryDatabase in database.ts), mai in quello dell'utente. Le date partono da oggi, così in
 * ogni giorno dell'anno ci sono una scadenza vicina, una spesa dell'anno in corso e i consumi.
 */
import type { IsoDate } from '@/domain/clock';
import { plusDays } from '@/domain/schedule';
import type { ServiceInput } from '@/domain/service';
import { basePlans } from '@/domain/standard-plans';
import type { VehicleInput } from '@/domain/vehicle';

import type { Db } from './database';
import { listOpenDeadlines, setDeadlineDueDate } from './deadlines';
import { saveFuelEntry } from './fuel';
import { listPlans } from './plans';
import { saveServiceRecord } from './services';
import { createVehicle } from './vehicles';

const VEHICLE: VehicleInput = {
  name: 'Auto di esempio',
  make: '',
  model: '',
  year: null,
  fuelType: 'benzina',
  timingDrive: 'catena',
  hasAdblue: false,
  plate: null,
  registrationDate: null,
  notes: null,
};

const FIRST_READING_DAYS_AGO = 420;

/** 26 km al giorno, fino ai 52.000 di oggi. */
function kmAt(daysAgo: number): number {
  return 52_000 - 26 * daysAgo;
}

const SERVICES: readonly (Pick<ServiceInput, 'category' | 'title' | 'costCents'> & { daysAgo: number })[] = [
  { daysAgo: 330, category: 'gomme', title: 'Gomme nuove', costCents: 32_000 },
  { daysAgo: 200, category: 'tagliando', title: 'Tagliando', costCents: 18_900 },
  { daysAgo: 95, category: 'batteria', title: 'Batteria nuova', costCents: 9_500 },
];

/** Un pieno ogni 24 giorni, l'ultimo oggi: litri (in centesimi di litro) e importo (in centesimi). */
const FUELS: readonly { daysAgo: number; litersCl: number; totalCents: number }[] = [
  { daysAgo: 120, litersCl: 3820, totalCents: 6_640 },
  { daysAgo: 96, litersCl: 3760, totalCents: 6_510 },
  { daysAgo: 72, litersCl: 3910, totalCents: 6_730 },
  { daysAgo: 48, litersCl: 3690, totalCents: 6_350 },
  { daysAgo: 24, litersCl: 3850, totalCents: 6_580 },
  { daysAgo: 0, litersCl: 3740, totalCents: 6_430 },
];

/** Tra quanti giorni scadono: l'assicurazione è la «Prossima», con il suo pulsante. */
const DUE_IN_DAYS: Partial<Record<string, number>> = { assicurazione: 9, bollo: 70, revisione: 400 };

/** Riempie un database vuoto e già preparato (prepareDatabase). */
export async function fillWithExampleData(db: Db, today: IsoDate): Promise<void> {
  const vehicleId = await createVehicle(db, VEHICLE, {
    initialKm: kmAt(FIRST_READING_DAYS_AGO),
    today: plusDays(today, -FIRST_READING_DAYS_AGO),
    planKeys: basePlans(VEHICLE.fuelType, VEHICLE).map((p) => p.key),
  });
  const planIds = (await listPlans(db, vehicleId)).map((p) => p.id);
  for (const { daysAgo, ...service } of SERVICES) {
    await saveServiceRecord(db, {
      id: null,
      vehicleId,
      input: { ...service, date: plusDays(today, -daysAgo), km: kmAt(daysAgo), workshop: null, notes: null },
      addPhotos: [],
      removeAttachmentIds: [],
      planIds: service.category === 'tagliando' ? planIds : [],
    });
  }
  for (const { daysAgo, ...fuel } of FUELS) {
    await saveFuelEntry(db, {
      id: null,
      vehicleId,
      input: {
        ...fuel,
        date: plusDays(today, -daysAgo),
        km: kmAt(daysAgo),
        fuel: 'benzina',
        isFull: true,
        missedPrevious: false,
        station: null,
        notes: null,
      },
    });
  }
  for (const deadline of await listOpenDeadlines(db, vehicleId)) {
    const days = DUE_IN_DAYS[deadline.type];
    if (days !== undefined) await setDeadlineDueDate(db, deadline.id, plusDays(today, days));
  }
}
