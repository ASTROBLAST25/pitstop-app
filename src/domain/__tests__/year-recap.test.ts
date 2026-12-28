/**
 * Prove di «Il tuo anno con l'auto» (v1.6, SPEC.md P79).
 */
import type { CostEntry } from '../costs';
import { kmByYear } from '../odometer-history';
import { kmDrivenInYear, yearRecap, type RecapFuelEntry, type YearRecapInput } from '../year-recap';

function readings(...items: [string, number][]) {
  return items.map(([date, km], i) => ({ id: `r${i}`, date, km }));
}

let n = 0;
function fuel(partial: Partial<RecapFuelEntry> & { date: string; km: number }): RecapFuelEntry {
  n += 1;
  return {
    id: `f${n}`,
    vehicleId: 'v1',
    fuel: 'benzina',
    litersCl: 4000,
    totalCents: 7000,
    isFull: true,
    missedPrevious: false,
    station: null,
    createdAt: `2026-01-01T00:00:${String(n).padStart(2, '0')}Z`,
    ...partial,
  };
}

function cost(date: string, cents: number, category: CostEntry['category'] = 'carburante', vehicleId = 'v1'): CostEntry {
  n += 1;
  return { source: 'intervento', id: `c${n}`, vehicleId, date, category, cents, label: 'x' };
}

function input(partial: Partial<YearRecapInput>): YearRecapInput {
  return {
    year: 2026,
    today: '2026-12-31',
    single: true,
    vehicles: [{ id: 'v1', fuelType: 'benzina', readings: [] }],
    costs: [],
    fuel: [],
    serviceDates: [],
    ...partial,
  };
}

describe('kmDrivenInYear', () => {
  it("senza letture o con una sola lettura (e niente prima) non si calcola", () => {
    expect(kmDrivenInYear([], 2026)).toBeNull();
    expect(kmDrivenInYear(readings(['2026-05-01', 1000]), 2026)).toBeNull();
  });

  it("con due letture nell'anno: la differenza", () => {
    expect(kmDrivenInYear(readings(['2026-02-01', 10_000], ['2026-11-01', 22_000]), 2026)).toBe(12_000);
  });

  it("con una lettura prima dell'anno, i km dell'anno si stimano in proporzione", () => {
    // 01/12/2025 → 31/01/2026: 61 giorni, 6.100 km; a gennaio ne toccano 31 giorni, cioè 3.100 km.
    const km = kmDrivenInYear(readings(['2025-12-01', 100_000], ['2026-01-31', 106_100], ['2026-12-01', 120_000]), 2026);
    expect(km).toBe(3_100 + 13_900);
  });

  it("i km tra l'ultima lettura dell'anno e il 31 dicembre contano nell'anno (come lo Storico)", () => {
    // 20/12/2025 → 10/01/2026: 21 giorni, 400 km; dal 21 al 31 dicembre sono 11 giorni, circa 210 km.
    const r = readings(['2025-01-01', 50_000], ['2025-12-20', 59_000], ['2026-01-10', 59_400]);
    const km = kmDrivenInYear(r, 2025);
    expect(km).toBeGreaterThan(9_200);
    expect(km).toBeLessThan(9_220);
    expect(km).toBe(kmByYear(r).find((y) => y.year === '2025')?.km);
  });

  it("una lettura di anni prima non fa contare gli anni in mezzo", () => {
    const km = kmDrivenInYear(readings(['2024-01-01', 0], ['2026-12-31', 3_000]), 2026);
    // Circa 1.000 km l'anno: nel 2026 ne restano circa 1.000.
    expect(km).toBeGreaterThan(900);
    expect(km).toBeLessThan(1_100);
  });

  it('km che non crescono: niente', () => {
    expect(kmDrivenInYear(readings(['2026-02-01', 5_000], ['2026-03-01', 5_000]), 2026)).toBeNull();
  });
});

describe('yearRecap', () => {
  it('un anno senza dati', () => {
    const r = yearRecap(input({ costs: [cost('2025-01-01', 1000)] }));
    expect(r.hasData).toBe(false);
    expect(r.topMonth).toBeNull();
    expect(r.station).toBeNull();
  });

  it('numeri di un anno completo per un auto', () => {
    const r = yearRecap(
      input({
        vehicles: [{ id: 'v1', fuelType: 'benzina', readings: readings(['2026-01-10', 10_000], ['2026-12-10', 24_000]) }],
        fuel: [
          fuel({ date: '2026-01-10', km: 10_000, station: 'Q8 via Roma' }),
          fuel({ date: '2026-02-10', km: 10_600, station: 'q8  via roma' }),
          fuel({ date: '2026-03-10', km: 11_200, station: 'Eni' }),
          fuel({ date: '2025-12-10', km: 9_000, station: 'Eni' }), // altro anno
        ],
        costs: [
          cost('2026-07-01', 30_000, 'gomme'),
          cost('2026-07-20', 18_000, 'carburante'),
          cost('2026-03-01', 20_000, 'carburante'),
          cost('2025-07-01', 50_000, 'gomme'),
        ],
        serviceDates: ['2026-07-01', '2026-09-01', '2025-01-01'],
      }),
    );
    expect(r.hasData).toBe(true);
    expect(r.kmDriven).toBe(14_000);
    expect(r.totalCents).toBe(68_000);
    expect(r.fuelCount).toBe(3);
    expect(r.fuelLitersCl).toBe(12_000);
    expect(r.topMonth).toEqual({ month: 7, cents: 48_000 });
    expect(r.topCategory?.category).toBe('carburante');
    expect(r.station).toEqual({ name: 'q8  via roma', count: 2 });
    expect(r.serviceCount).toBe(2); // anche senza costo
    expect(r.consumption).toHaveLength(1);
    expect(r.consumption[0].consumption).toEqual({ distanceKm: 2_200, litersCl: 12_000 }); // anche il tratto dal pieno di dicembre 2025, come nei Rifornimenti
    expect(r.comparison?.percent).toBe(36);
  });

  it('bifuel: un consumo per carburante, con la nota', () => {
    const r = yearRecap(
      input({
        vehicles: [{ id: 'v1', fuelType: 'benzina_gpl', readings: [] }],
        fuel: [
          fuel({ date: '2026-01-01', km: 1_000, fuel: 'gpl' }),
          fuel({ date: '2026-01-10', km: 1_400, fuel: 'gpl' }),
          fuel({ date: '2026-01-02', km: 1_010, fuel: 'benzina' }), // GPL in mezzo: niente consumo (P113)
          fuel({ date: '2026-02-02', km: 1_900, fuel: 'benzina' }),
          fuel({ date: '2026-03-02', km: 2_400, fuel: 'benzina' }),
        ],
      }),
    );
    expect(r.consumption.map((c) => c.fuel)).toEqual(['benzina', 'gpl']);
    expect(r.consumption[0].consumption.distanceKm).toBe(500);
    expect(r.consumption.every((c) => c.note !== null)).toBe(true);
  });

  it('tutti i veicoli: km sommati (anche archiviati), niente consumo medio', () => {
    const r = yearRecap(
      input({
        single: false,
        vehicles: [
          { id: 'v1', fuelType: 'benzina', readings: readings(['2026-01-01', 0], ['2026-06-01', 5_000]) },
          { id: 'v2', fuelType: 'diesel', readings: readings(['2026-01-01', 0], ['2026-06-01', 3_000]) },
          { id: 'v3', fuelType: 'diesel', readings: [] },
        ],
        fuel: [fuel({ date: '2026-01-01', km: 0 }), fuel({ date: '2026-02-01', km: 500, vehicleId: 'v2' })],
      }),
    );
    expect(r.kmDriven).toBe(8_000);
    expect(r.consumption).toEqual([]);
    expect(r.fuelCount).toBe(2);
  });

  it('a parità di rifornimenti vince il distributore usato più di recente', () => {
    const r = yearRecap(
      input({
        fuel: [
          fuel({ date: '2026-01-01', km: 0, station: 'Eni' }),
          fuel({ date: '2026-01-10', km: 50, station: 'Q8' }),
          fuel({ date: '2026-02-01', km: 100, station: 'Eni' }),
          fuel({ date: '2026-03-01', km: 200, station: 'Q8' }),
        ],
      }),
    );
    expect(r.station).toEqual({ name: 'Q8', count: 2 });
  });

  it('con una volta sola per distributore, nessuno è «il tuo distributore» (P86)', () => {
    const r = yearRecap(
      input({
        fuel: [fuel({ date: '2026-01-01', km: 0, station: 'Eni' }), fuel({ date: '2026-02-01', km: 100, station: 'Q8' })],
      }),
    );
    expect(r.station).toBeNull();
  });
});
