/**
 * Consumi con auto a GPL vere e casi al limite (P113): dove l'app mostra un numero deve essere vicino a
 * quello vero, e non deve chiedere «Sei sicuro?» per dati giusti.
 */
import { gplCarFuels, GPL_CARS, type GplCar } from '@/test-utils/gpl-cars';

import {
  consumptionSegments,
  fuelSummary,
  isSuspiciousPrice,
  MAX_LITERS_CL,
  missingConsumptionReason,
  oddConsumption,
  yearConsumption,
  type Consumption,
  type FuelKind,
} from '../fuel';

const TODAY = '2026-12-28';
const CARS = Object.entries(GPL_CARS) as [keyof typeof GPL_CARS, GplCar][];

const entriesOf = (car: GplCar) =>
  gplCarFuels(car).map((f, i) => ({ ...f, id: `${f.fuel}-${f.date}`, createdAt: String(i).padStart(3, '0') }));
const kmPerLiter = (c: Consumption) => (c.distanceKm * 100) / c.litersCl;
/** Il consumo mostrato su un pieno, in km/l con un decimale; se manca, il motivo. */
const shown = (car: GplCar, fuel: FuelKind, date: string) => {
  const list = entriesOf(car);
  const segment = consumptionSegments(list).find((s) => s.toId === `${fuel}-${date}`);
  return segment ? Math.round(kmPerLiter(segment) * 10) / 10 : missingConsumptionReason(list, `${fuel}-${date}`);
};
/** Il consumo vero nell'anno: solo i km fatti con quel carburante. */
const real = (car: GplCar, use: 'gas' | 'petrol') => {
  const drives = car.trips.flatMap((t) => (t[use] ? [t[use]] : []));
  return drives.reduce((s, [km]) => s + km, 0) / drives.reduce((s, [km, l]) => s + (km * l) / 100, 0);
};

const BETWEEN = "Non si calcola: in mezzo c'è del GPL";
const TOO_FAR = 'Non si calcola: troppi km per quei litri';

describe.each(CARS)('%s', (_key, car) => {
  test('i dati di prova sono possibili: nessun rifornimento supera il serbatoio', () => {
    for (const f of gplCarFuels(car)) {
      expect(f.litersCl).toBeLessThanOrEqual(car.tank[f.fuel as 'gpl' | 'benzina'] * 100);
      expect(f.litersCl).toBeLessThanOrEqual(MAX_LITERS_CL);
      expect(isSuspiciousPrice(f.totalCents, f.litersCl)).toBe(false);
    }
  });

  test('registrandoli uno alla volta non chiede mai «Sei sicuro di km e litri?»', () => {
    const list = entriesOf(car);
    list.forEach((e, i) => expect(oddConsumption(list.slice(0, i), e, 'benzina_gpl')).toBeNull());
  });

  test('la media del GPL dell\'anno è vicina a quella vera (entro il 5%)', () => {
    const { consumption, note } = fuelSummary(entriesOf(car), 'benzina_gpl', TODAY).perFuel[0];
    expect(Math.abs(kmPerLiter(consumption!) / real(car, 'gas') - 1)).toBeLessThan(0.05);
    expect(note).toContain('Indicativo');
  });

  test('ogni pieno ha un consumo o un motivo', () => {
    const list = entriesOf(car);
    const withConsumption = new Set(consumptionSegments(list).map((s) => s.toId));
    for (const e of list) expect(missingConsumptionReason(list, e.id) === null).toBe(withConsumption.has(e.id));
  });
});

test('Sportage: 1.206 km con un pieno si vedono, 1.200 km fatti quasi tutti a benzina no', () => {
  const car = GPL_CARS.sportage;
  expect(shown(car, 'gpl', '2026-03-29')).toBe(23.4);
  expect(shown(car, 'gpl', '2026-04-26')).toBe(17.1); // benzina messa nella sosta prima: si va a gas lo stesso
  expect(shown(car, 'gpl', '2026-06-01')).toBe(TOO_FAR);
  expect(shown(car, 'benzina', '2026-04-20')).toBe(BETWEEN); // sarebbero 1.265 km/l
  expect(fuelSummary(entriesOf(car), 'benzina_gpl', TODAY).perFuel[1].consumption).toBeNull();
});

test("Niro: un'estate a benzina dà il consumo a benzina giusto, poi si torna al GPL", () => {
  const car = GPL_CARS.niro;
  expect(shown(car, 'benzina', '2026-06-01')).toBe('Primo pieno: punto di partenza');
  expect(['2026-06-25', '2026-07-20', '2026-08-16'].map((d) => shown(car, 'benzina', d))).toEqual([18.9, 16.7, 18.9]);
  expect(shown(car, 'gpl', '2026-09-10')).toBe(TOO_FAR); // in mezzo 2.560 km a benzina
  expect(shown(car, 'gpl', '2026-10-12')).toBe(15.7);
  expect(fuelSummary(entriesOf(car), 'benzina_gpl', TODAY).perFuel[1].note).toContain('fatta a GPL');
});

test('Duster: metà gas e metà benzina non gonfia la media', () => {
  expect(shown(GPL_CARS.duster, 'gpl', '2026-04-22')).toBe(20.7);
  expect(shown(GPL_CARS.duster, 'gpl', '2026-06-05')).toBe(TOO_FAR);
});

test('Grand Cherokee: 4,2 km/l in città è un consumo possibile', () => {
  expect(shown(GPL_CARS.grandCherokee, 'gpl', '2026-04-10')).toBe(4.2);
});

describe('Yaris: impianto montato e poi tolto', () => {
  const list = entriesOf(GPL_CARS.yaris);
  test("i consumi a benzina di prima dell'impianto restano normali", () => {
    expect(shown(GPL_CARS.yaris, 'benzina', '2026-03-20')).toBe(27.8);
    const petrol = fuelSummary(list, 'benzina_gpl', TODAY).perFuel[1];
    expect(kmPerLiter(petrol.consumption!)).toBeCloseTo(27.3, 1);
    expect(petrol.note).toBeNull();
  });
  test("tolto l'impianto, il primo pieno di benzina dopo il GPL non fa chiedere «Sei sicuro?»", () => {
    const next = { ...list[0], id: 'dopo', date: '2026-12-20', km: 76_100, litersCl: 1_500, createdAt: '999' };
    expect(oddConsumption(list, next, 'benzina')).toBeNull(); // 955 km con 15 litri, quasi tutti a gas
  });
  test('tolto l\'impianto, i tratti con il GPL in mezzo restano senza numero', () => {
    const petrol = yearConsumption(consumptionSegments(list), '2026').find((c) => c.fuel === 'benzina');
    expect(petrol?.consumption.distanceKm).toBe(2_630);
    expect(shown(GPL_CARS.yaris, 'benzina', '2026-09-30')).toBe(BETWEEN);
  });
});

describe("l'ordine di inserimento nella stessa sosta non conta", () => {
  const base = { totalCents: 1000, isFull: true, missedPrevious: false };
  const stop = (id: string, fuel: FuelKind, date: string, km: number, litersCl: number, createdAt: string) =>
    ({ ...base, id, fuel, date, km, litersCl, createdAt });
  test.each([['1', '2'], ['2', '1']])('GPL inserito come %s, benzina come %s', (gpl, petrol) => {
    const list = [
      stop('g', 'gpl', '2026-01-01', 1000, 3000, gpl),
      stop('b', 'benzina', '2026-01-01', 1000, 3000, petrol),
      stop('b2', 'benzina', '2026-02-01', 1500, 3000, '3'),
    ];
    expect(missingConsumptionReason(list, 'b2')).toBe(BETWEEN);
    // GPL messo solo all'arrivo: quei km sono stati fatti a benzina.
    const arrival = [list[1], list[2], stop('g2', 'gpl', '2026-02-01', 1500, 3000, gpl === '1' ? '0' : '9')];
    expect(consumptionSegments(arrival).map((s) => s.toId)).toEqual(['b2']);
  });
});

test('benzina parziale con del GPL in mezzo: non promette il prossimo pieno', () => {
  const e = (id: string, fuel: FuelKind, km: number, isFull = true) =>
    ({ id, fuel, km, isFull, date: `2026-01-0${id}`, litersCl: 2000, missedPrevious: false, createdAt: id });
  expect(missingConsumptionReason([e('1', 'benzina', 1000), e('2', 'gpl', 1100), e('3', 'benzina', 1200, false)], '3')).toBe('Non entra nel consumo');
  expect(missingConsumptionReason([e('1', 'benzina', 1000), e('3', 'benzina', 1200, false)], '3')).toBe('Si conta nel prossimo pieno');
});
