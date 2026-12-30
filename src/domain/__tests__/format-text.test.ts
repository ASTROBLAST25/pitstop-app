import { keepUnits, withArticle } from '../format';
import { forCarText } from '../vehicle';

describe('articolo davanti alla data', () => {
  it('si apostrofa solo con otto e undici', () => {
    expect(withArticle('il', '2026-12-01')).toBe('il 01/12/2026');
    expect(withArticle('il', '2026-12-08')).toBe("l'08/12/2026");
    expect(withArticle('il', '2026-12-11')).toBe("l'11/12/2026");
    expect(withArticle('il', '2026-12-18')).toBe('il 18/12/2026');
    expect(withArticle('del', '2026-12-08')).toBe("dell'08/12/2026");
    expect(withArticle('al', '2026-12-11')).toBe("all'11/12/2026");
  });

  it('tiene la maiuscola di inizio frase', () => {
    expect(withArticle('Il', '2026-12-08')).toBe("L'08/12/2026");
    expect(withArticle('Dal', '2026-12-11')).toBe("Dall'11/12/2026");
    expect(withArticle('Dal', '2026-12-07')).toBe('Dal 07/12/2026');
  });
});

describe('numero e unità sulla stessa riga', () => {
  it('unisce numero e unità con uno spazio che non va a capo', () => {
    expect(keepUnits('10.270 km')).toBe('10.270\u00a0km');
    expect(keepUnits('72 mesi · 2.437 €')).toBe('72\u00a0mesi · 2.437\u00a0€');
    expect(keepUnits('13,3 km/l · 7,5 l/100 km')).toBe('13,3\u00a0km/l · 7,5\u00a0l/100\u00a0km');
    expect(keepUnits('≈ 1.000 km')).toBe('≈\u00a01.000\u00a0km');
    expect(keepUnits('1.2 69 CV · 51 kW')).toBe('1.2 69\u00a0CV · 51\u00a0kW');
  });

  it('lascia stare le parole che cominciano come un\'unità', () => {
    expect(keepUnits('2 lavori, 3 anniversari, 1 mesetto')).toBe('2 lavori, 3 anniversari, 1 mesetto');
  });
});

describe('«per un\'auto…»', () => {
  it('dice l\'alimentazione come si parla', () => {
    expect(forCarText('benzina')).toBe("un'auto a benzina");
    expect(forCarText('diesel')).toBe("un'auto diesel");
    expect(forCarText('benzina_gpl')).toBe("un'auto a benzina e GPL");
    expect(forCarText('altro')).toBe('questa auto');
  });
});
