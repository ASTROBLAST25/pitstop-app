/** Tutorial (v1.6, SPEC.md P85): i passi del giro, cosa si illumina e l'ordine con le Novità all'avvio. */
import { bubbleSide, startupPages, TOUR_STEPS, visibleSpot } from '../tutorial';

test('9 passi, che passano da tutte le schede e finiscono in Home', () => {
  expect(TOUR_STEPS).toHaveLength(9);
  expect(TOUR_STEPS[1]).toMatchObject({ tab: 'home', target: 'scheda' });
  expect(new Set(TOUR_STEPS.map((s) => s.tab))).toEqual(new Set(['home', 'interventi', 'scadenze', 'rifornimenti', 'costi']));
  expect(TOUR_STEPS[8]).toMatchObject({ tab: 'home', target: 'impostazioni' });
});

describe('cosa si illumina', () => {
  const area = { x: 0, y: 100, width: 400, height: 600 };

  test('tutto visibile: com\'è', () => {
    const target = { x: 20, y: 200, width: 100, height: 50 };
    expect(visibleSpot(target, area)).toEqual(target);
  });

  test('un po\' fuori: solo la parte che si vede', () => {
    expect(visibleSpot({ x: 20, y: 600, width: 100, height: 150 }, area)).toEqual({ x: 20, y: 600, width: 100, height: 100 });
  });

  test('quasi tutto o tutto fuori: niente', () => {
    expect(visibleSpot({ x: 20, y: 660, width: 100, height: 150 }, area)).toBeNull();
    expect(visibleSpot({ x: 20, y: 900, width: 100, height: 50 }, area)).toBeNull();
    expect(visibleSpot({ x: 0, y: 0, width: 0, height: 0 }, area)).toBeNull();
  });
});

test('fumetto sotto, sopra, o in fondo se non c\'è posto', () => {
  const card = { x: 16, y: 60, width: 380, height: 150 };
  const plus = { x: 330, y: 600, width: 60, height: 60 };
  expect(bubbleSide(card, 740, 1.1)).toBe('sotto');
  expect(bubbleSide(plus, 740, 1.1)).toBe('sopra');
  expect(bubbleSide({ ...card, height: 300 }, 740, 2)).toBe('fondo');
});

test('primo avvio: solo il tutorial', () => {
  expect(startupPages({ showWhatsNew: false, tourSeen: false })).toEqual(['tutorial']);
});

test('chi aggiorna: il tutorial sotto le Novità, così si vede dopo', () => {
  expect(startupPages({ showWhatsNew: true, tourSeen: false })).toEqual(['tutorial', 'novita']);
});

test('già visto: solo le Novità, o niente', () => {
  expect(startupPages({ showWhatsNew: true, tourSeen: true })).toEqual(['novita']);
  expect(startupPages({ showWhatsNew: false, tourSeen: true })).toEqual([]);
});
