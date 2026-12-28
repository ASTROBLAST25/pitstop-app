/**
 * Auto a GPL vere per provare i consumi (P113): serbatoi e consumi delle prove su strada, viaggi e km
 * inventati. L'utente ha chiesto di tenerle. Le fonti e i valori stimati sono in
 * documenti/AUTO-GPL-DI-PROVA-28-12-2026.md. Le usano solo i test: non finiscono nell'app.
 *
 * Ogni viaggio dice quanti km sono fatti a gas e quanti a benzina, cosa che l'app non può sapere: così
 * si confronta il consumo mostrato con quello vero.
 */
import type { IsoDate } from '@/domain/clock';
import type { FuelInput, FuelKind } from '@/domain/fuel';

/** Km e litri per 100 km. */
type Drive = readonly [km: number, litersPer100: number];

interface Trip {
  date: IsoDate;
  gas?: Drive;
  petrol?: Drive;
  /** Cosa si riempie alla fine del viaggio. */
  fill: 'gpl' | 'benzina' | 'entrambi';
  /** Solo una parte: litri messi, senza riempire. */
  partialLiters?: number;
  note?: string;
}

export interface GplCar {
  name: string;
  make: string;
  model: string;
  year: number;
  /** Litri utili. */
  tank: { gpl: number; benzina: number };
  startKm: number;
  trips: readonly Trip[];
}

const BOTH = 'Pieno di GPL e di benzina nella stessa sosta';

export const GPL_CARS = {
  /** Autonomia lunghissima: 1.206 km con un pieno guidando piano. */
  sportage: {
    name: 'Prova Sportage GPL',
    make: 'Kia',
    model: 'Sportage Tri-Fuel',
    year: 2026,
    tank: { gpl: 52, benzina: 52 },
    startKm: 12_000,
    trips: [
      { date: '2026-01-10', fill: 'entrambi', note: BOTH },
      { date: '2026-02-03', gas: [715, 7.0], petrol: [15, 5.7], fill: 'gpl', note: 'Uso misto' },
      { date: '2026-02-27', gas: [630, 8.1], petrol: [9, 6.6], fill: 'gpl', note: 'Autostrada' },
      { date: '2026-03-29', gas: [1_196, 4.3], petrol: [10, 3.5], fill: 'gpl', note: 'Guidando molto piano: 1.206 km' },
      { date: '2026-04-20', gas: [700, 7.0], petrol: [14, 5.7], fill: 'entrambi', note: `${BOTH}, per un viaggio` },
      { date: '2026-04-26', gas: [860, 5.9], petrol: [6, 4.8], fill: 'gpl', note: 'Viaggio, tutto a gas' },
      { date: '2026-06-01', gas: [400, 7.0], petrol: [800, 5.7], fill: 'entrambi', note: 'Finito il GPL: 800 km a benzina' },
      { date: '2026-07-10', gas: [300, 7.0], petrol: [6, 5.7], fill: 'gpl', partialLiters: 20, note: 'Solo 20 litri' },
      { date: '2026-08-02', gas: [410, 7.0], petrol: [8, 5.7], fill: 'gpl' },
      { date: '2026-10-05', gas: [720, 7.0], petrol: [15, 5.7], fill: 'gpl' },
      { date: '2026-12-20', gas: [690, 7.4], petrol: [22, 6.0], fill: 'gpl', note: 'Inverno' },
    ],
  },
  /** Un'estate solo a benzina, poi di nuovo gas. */
  niro: {
    name: 'Prova Niro GPL',
    make: 'Kia',
    model: 'Niro Tri-Fuel',
    year: 2024,
    tank: { gpl: 40, benzina: 42 },
    startKm: 30_000,
    trips: [
      { date: '2026-01-15', fill: 'gpl' },
      { date: '2026-02-10', gas: [600, 6.5], petrol: [12, 5.3], fill: 'gpl' },
      { date: '2026-03-08', gas: [535, 7.3], petrol: [9, 6.0], fill: 'gpl', note: 'Autostrada' },
      { date: '2026-04-19', gas: [990, 4.0], petrol: [10, 3.3], fill: 'gpl', note: 'Guidando molto piano: 1.000 km' },
      { date: '2026-06-01', gas: [600, 6.5], petrol: [100, 5.3], fill: 'benzina', note: 'Finito il GPL: da qui solo benzina' },
      { date: '2026-06-25', petrol: [700, 5.3], fill: 'benzina' },
      { date: '2026-07-20', petrol: [640, 6.0], fill: 'benzina', note: 'Autostrada' },
      { date: '2026-08-16', petrol: [720, 5.3], fill: 'benzina' },
      { date: '2026-09-10', petrol: [500, 5.3], fill: 'gpl', note: 'Di nuovo a gas' },
      { date: '2026-10-12', gas: [590, 6.5], petrol: [12, 5.3], fill: 'gpl' },
      { date: '2026-12-15', gas: [575, 6.7], petrol: [15, 5.6], fill: 'gpl' },
    ],
  },
  /** Metà a gas e metà a benzina: il caso che l'app non può riconoscere. */
  duster: {
    name: 'Prova Duster GPL',
    make: 'Dacia',
    model: 'Duster ECO-G 100',
    year: 2024,
    tank: { gpl: 50, benzina: 50 },
    startKm: 20_000,
    trips: [
      { date: '2026-01-12', fill: 'entrambi', note: BOTH },
      { date: '2026-02-14', gas: [780, 6.3], petrol: [10, 5.2], fill: 'gpl', note: 'Uso misto' },
      { date: '2026-03-10', gas: [530, 9.2], petrol: [10, 7.5], fill: 'gpl', note: 'Autostrada' },
      { date: '2026-04-22', gas: [1_005, 4.9], petrol: [15, 4.0], fill: 'gpl', note: 'Guidando molto piano: 1.020 km' },
      { date: '2026-06-05', gas: [500, 6.3], petrol: [500, 5.2], fill: 'entrambi', note: 'Metà gas e metà benzina' },
      { date: '2026-08-01', gas: [600, 6.3], petrol: [600, 5.2], fill: 'entrambi', note: 'Metà gas e metà benzina' },
      { date: '2026-10-08', gas: [760, 6.3], petrol: [10, 5.2], fill: 'gpl' },
      { date: '2026-12-18', gas: [740, 6.5], petrol: [20, 5.4], fill: 'gpl' },
    ],
  },
  /** L'altro estremo: un V8 che beve molto, anche con il rimorchio. */
  grandCherokee: {
    name: 'Prova Grand Cherokee GPL',
    make: 'Jeep',
    model: 'Grand Cherokee 5.7 V8',
    year: 2007,
    tank: { gpl: 70, benzina: 78 },
    startKm: 180_000,
    trips: [
      { date: '2026-02-01', fill: 'entrambi', note: BOTH },
      { date: '2026-02-20', gas: [370, 18.1], petrol: [10, 15], fill: 'gpl' },
      { date: '2026-03-15', gas: [320, 20.8], petrol: [8, 17.5], fill: 'gpl', note: 'Con il rimorchio' },
      { date: '2026-04-10', gas: [270, 25], petrol: [15, 21], fill: 'gpl', note: 'Solo città' },
      { date: '2026-05-05', gas: [360, 18.1], petrol: [10, 15], fill: 'entrambi', note: BOTH },
      { date: '2026-09-01', gas: [350, 18.9], petrol: [10, 15.5], fill: 'gpl' },
      { date: '2026-12-10', gas: [340, 19.5], petrol: [14, 16], fill: 'gpl' },
    ],
  },
  /** Ibrida a benzina, a cui a giugno si monta l'impianto GPL. */
  yaris: {
    name: 'Prova Yaris GPL',
    make: 'Toyota',
    model: 'Yaris Hybrid',
    year: 2016,
    tank: { gpl: 32, benzina: 36 },
    startKm: 70_000,
    trips: [
      { date: '2026-01-05', fill: 'benzina', note: 'Ancora solo a benzina' },
      { date: '2026-02-12', petrol: [850, 3.8], fill: 'benzina' },
      { date: '2026-03-20', petrol: [900, 3.6], fill: 'benzina' },
      { date: '2026-05-02', petrol: [880, 3.6], fill: 'benzina' },
      { date: '2026-06-10', petrol: [300, 3.6], fill: 'gpl', note: 'Impianto GPL appena montato' },
      { date: '2026-07-08', gas: [660, 4.6], petrol: [20, 3.8], fill: 'gpl' },
      { date: '2026-08-05', gas: [850, 3.7], petrol: [15, 3.1], fill: 'gpl', note: 'Guidando molto piano' },
      { date: '2026-09-30', gas: [650, 4.6], petrol: [20, 3.8], fill: 'entrambi', note: BOTH },
      { date: '2026-12-12', gas: [600, 5.0], petrol: [30, 4.2], fill: 'gpl' },
    ],
  },
} as const satisfies Record<string, GplCar>;

/** Prezzi inventati, in millesimi di euro al litro. */
const PRICE_MILLI: Record<'gpl' | 'benzina', number> = { gpl: 789, benzina: 1_749 };

/** I rifornimenti da registrare, con i litri che servono davvero dopo quei viaggi. */
export function gplCarFuels(car: GplCar): FuelInput[] {
  const missing = { gpl: 0, benzina: 0 }; // centilitri consumati e non ancora rimessi
  let km = car.startKm;
  return car.trips.flatMap((trip, index) => {
    const [gasKm, gasL100] = trip.gas ?? [0, 0];
    const [petrolKm, petrolL100] = trip.petrol ?? [0, 0];
    km += gasKm + petrolKm;
    missing.gpl += Math.round(gasKm * gasL100);
    missing.benzina += Math.round(petrolKm * petrolL100);
    const fuels: ('gpl' | 'benzina')[] = trip.fill === 'entrambi' ? ['gpl', 'benzina'] : [trip.fill];
    return fuels.map((fuel): FuelInput => {
      // Il primo pieno è solo il punto di partenza: 20 litri qualsiasi.
      const litersCl = index === 0 ? 2_000 : trip.partialLiters ? trip.partialLiters * 100 : missing[fuel] || 500;
      missing[fuel] = Math.max(0, missing[fuel] - litersCl);
      return {
        date: trip.date,
        km,
        fuel: fuel satisfies FuelKind,
        litersCl,
        totalCents: Math.round((litersCl * PRICE_MILLI[fuel]) / 1000),
        isFull: trip.partialLiters === undefined,
        missedPrevious: false,
        station: null,
        notes: trip.note ?? null,
      };
    });
  });
}
