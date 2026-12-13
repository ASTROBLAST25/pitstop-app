/**
 * Prezzo al litro: andamento e distributori (v1.1, SPEC.md P57). Scelte dell'utente del
 * 13/12/2026: un punto per rifornimento, ultimi 12 mesi con "Tutto", distributori con almeno 2
 * rifornimenti nell'ultimo anno, maiuscole e spazi non contano nel nome.
 */
import {
  formatMilliPerLiter,
  formatPricePerLiter,
  priceFuels,
  pricePoints,
  priceStats,
  stationKey,
  stationPrices,
  type FuelKind,
} from '../fuel';

const TODAY = '2026-12-13';
let counter = 0;

/** Rifornimento di prova: data, litri in cl, importo in centesimi, distributore. */
function entry(date: string, litersCl: number, totalCents: number, station: string | null, fuel: FuelKind = 'gpl') {
  counter += 1;
  return {
    id: `p${String(counter).padStart(3, '0')}`,
    date,
    km: 100_000 + counter * 500,
    fuel,
    litersCl,
    isFull: true,
    missedPrevious: false,
    createdAt: `2026-12-13T10:00:${String(counter % 60).padStart(2, '0')}.000Z`,
    totalCents,
    station,
  };
}

describe('prezzo al litro', () => {
  test('formato a tre decimali, uguale a quello delle righe dei rifornimenti', () => {
    expect(formatMilliPerLiter(789)).toBe('0,789 €/l');
    expect(formatMilliPerLiter(1805)).toBe('1,805 €/l');
    expect(formatPricePerLiter(3156, 4000)).toBe('0,789 €/l');
  });

  test('punti: solo il carburante scelto, dal più vecchio; 12 mesi o tutto', () => {
    const old = entry('2025-06-01', 4000, 3000, 'Eni');
    const a = entry('2026-11-20', 4000, 3200, 'Eni');
    const b = entry('2026-03-01', 4000, 3100, null);
    const petrol = entry('2026-05-01', 1000, 1800, 'Eni', 'benzina');
    const all = [a, old, petrol, b];
    expect(pricePoints(all, 'gpl', 'anno', TODAY).map((p) => p.id)).toEqual([b.id, a.id]);
    expect(pricePoints(all, 'gpl', 'tutto', TODAY).map((p) => p.id)).toEqual([old.id, b.id, a.id]);
    expect(pricePoints(all, 'gpl', 'anno', TODAY)[1]).toEqual({ id: a.id, date: '2026-11-20', milli: 800, station: 'Eni' });
    expect(pricePoints(all, 'diesel', 'tutto', TODAY)).toEqual([]);
  });

  test('esattamente un anno fa è fuori dai 12 mesi, il giorno dopo è dentro', () => {
    const out = entry('2025-12-13', 4000, 3000, null);
    const inside = entry('2025-12-14', 4000, 3000, null);
    expect(pricePoints([out, inside], 'gpl', 'anno', TODAY).map((p) => p.id)).toEqual([inside.id]);
  });

  test('media pagata = importi / litri (non la media dei prezzi); il più basso e il più alto', () => {
    const cheap = entry('2026-01-10', 1000, 700, null); // 0,700 su 10 l
    const dear = entry('2026-02-10', 4000, 3600, null); // 0,900 su 40 l
    const points = pricePoints([cheap, dear], 'gpl', 'anno', TODAY);
    const stats = priceStats([cheap, dear], points);
    expect(stats?.averageMilli).toBe(860); // 43,00 € / 50 l; la media dei prezzi sarebbe 0,800
    expect(stats?.lowest.id).toBe(cheap.id);
    expect(stats?.highest.id).toBe(dear.id);
    expect(priceStats([], [])).toBeNull();
  });

  test('a parità di prezzo, il più basso e il più alto sono il primo in ordine di data', () => {
    const first = entry('2026-01-10', 1000, 800, null);
    const second = entry('2026-02-10', 1000, 800, null);
    const stats = priceStats([first, second], pricePoints([first, second], 'gpl', 'anno', TODAY));
    expect(stats?.lowest.id).toBe(first.id);
    expect(stats?.highest.id).toBe(first.id);
  });
});

describe('distributori', () => {
  test('maiuscole e spazi non contano', () => {
    expect(stationKey('Eni')).toBe(stationKey('ENI '));
    expect(stationKey('  Q8  via Roma')).toBe(stationKey('q8 via roma'));
    expect(stationKey('Eni')).not.toBe(stationKey('Esso'));
    expect(stationKey('   ')).toBe('');
  });

  test('almeno 2 rifornimenti nell\'ultimo anno; dal più conveniente; nome scritto l\'ultima volta', () => {
    const list = [
      entry('2026-01-10', 4000, 3200, 'eni'),
      entry('2026-06-10', 4000, 3000, 'ENI '),
      entry('2026-09-10', 4000, 3100, 'Eni Via Roma'), // un altro distributore, con un solo rifornimento: non entra
      entry('2026-02-10', 4000, 2960, 'Q8'),
      entry('2026-08-10', 4000, 2960, 'Q8'),
      entry('2026-03-10', 4000, 2800, 'Esso'), // uno solo: non entra
      entry('2025-03-10', 4000, 2800, 'Esso'), // più di un anno fa: non conta
      entry('2026-04-10', 4000, 2800, null),
      entry('2026-05-10', 4000, 2800, '  '),
      entry('2026-05-11', 1000, 1800, 'Esso', 'benzina'), // altro carburante: non conta
    ];
    expect(stationPrices(list, 'gpl', TODAY)).toEqual([
      { name: 'Q8', averageMilli: 740, count: 2 },
      { name: 'ENI', averageMilli: 775, count: 2 },
    ]);
  });

  test('a parità di prezzo, in ordine di nome; nessun distributore se mancano i nomi', () => {
    const list = [
      entry('2026-01-10', 1000, 800, 'Tamoil'),
      entry('2026-02-10', 1000, 800, 'Tamoil'),
      entry('2026-01-11', 1000, 800, 'Agip'),
      entry('2026-02-11', 1000, 800, 'Agip'),
    ];
    expect(stationPrices(list, 'gpl', TODAY).map((s) => s.name)).toEqual(['Agip', 'Tamoil']);
    expect(stationPrices([entry('2026-01-10', 1000, 800, null)], 'gpl', TODAY)).toEqual([]);
  });
});

describe('carburanti della pagina', () => {
  test('solo quelli con rifornimenti, prima quelli del veicolo', () => {
    expect(priceFuels([{ fuel: 'benzina' }, { fuel: 'gpl' }], 'benzina_gpl')).toEqual(['gpl', 'benzina']);
    expect(priceFuels([{ fuel: 'benzina' }], 'benzina_gpl')).toEqual(['benzina']);
    expect(priceFuels([{ fuel: 'gpl' }, { fuel: 'diesel' }], 'diesel')).toEqual(['diesel', 'gpl']);
    expect(priceFuels([], 'benzina')).toEqual([]);
  });
});
