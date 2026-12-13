/** Tutorial (v1.2, SPEC.md P60): le 5 pagine e l'ordine con le Novità all'avvio. */
import { startupPages, TUTORIAL_PAGES } from '../tutorial';

test('5 pagine, una per scheda, ognuna con titolo e testo', () => {
  expect(TUTORIAL_PAGES.map((p) => p.title)).toEqual(['Home', 'Interventi', 'Scadenze', 'Rifornimenti', 'Costi']);
  for (const page of TUTORIAL_PAGES) expect(page.text.length).toBeGreaterThan(40);
  expect(new Set(TUTORIAL_PAGES.map((p) => p.key)).size).toBe(5);
});

test('primo avvio: solo il tutorial', () => {
  expect(startupPages({ showWhatsNew: false, tutorialSeen: false })).toEqual(['tutorial']);
});

test("chi aggiorna: il tutorial sotto le Novità, così si vede dopo", () => {
  expect(startupPages({ showWhatsNew: true, tutorialSeen: false })).toEqual(['tutorial', 'novita']);
});

test('già visto: solo le Novità, o niente', () => {
  expect(startupPages({ showWhatsNew: true, tutorialSeen: true })).toEqual(['novita']);
  expect(startupPages({ showWhatsNew: false, tutorialSeen: true })).toEqual([]);
});
