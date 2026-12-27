/**
 * Test: ricerca e filtri degli elenchi Interventi e Rifornimenti (v1.1, SPEC.md §6.2 S2 e S9).
 */
import {
  filterFuel,
  filterServices,
  jobsFound,
  fuelFiltersActive,
  matchesSearch,
  NO_FUEL_FILTERS,
  NO_SERVICE_FILTERS,
  noteSnippet,
  normalizePeriod,
  normalizeSearch,
  periodLabel,
  searchWords,
  serviceFilterCategory,
  serviceFiltersActive,
} from '../search';

describe('ricerca per parola', () => {
  it('maiuscole e accenti non contano', () => {
    expect(normalizeSearch('Perché CITTÀ')).toBe('perche citta');
    expect(matchesSearch(searchWords('citta'), ['Officina della Città'])).toBe(true);
    expect(matchesSearch(searchWords('PERCHÉ'), ['perche'])).toBe(true);
  });

  it('tutte le parole, in qualsiasi ordine e in testi diversi', () => {
    const texts = ['Cambio pastiglie', 'Officina Rossi', null];
    expect(matchesSearch(searchWords('rossi pastiglie'), texts)).toBe(true);
    expect(matchesSearch(searchWords('rossi dischi'), texts)).toBe(false);
    expect(matchesSearch(searchWords('past'), texts)).toBe(true);
  });

  it('ricerca vuota o solo spazi: trova tutto', () => {
    expect(searchWords('   ')).toEqual([]);
    expect(matchesSearch([], [])).toBe(true);
  });
});

describe('periodo', () => {
  it('mette in ordine le date invertite e scarta il periodo vuoto', () => {
    expect(normalizePeriod({ from: '2026-09-30', to: '2026-03-01' })).toEqual({ from: '2026-03-01', to: '2026-09-30' });
    expect(normalizePeriod({ from: null, to: null })).toBeNull();
    expect(normalizePeriod({ from: '2026-03-01', to: null })).toEqual({ from: '2026-03-01', to: null });
  });

  it('scritta del periodo', () => {
    expect(periodLabel({ from: '2026-03-01', to: '2026-09-30' })).toBe('Dal 01/03/2026 al 30/09/2026');
    expect(periodLabel({ from: '2026-03-01', to: null })).toBe('Dal 01/03/2026');
    expect(periodLabel({ from: null, to: '2026-09-30' })).toBe('Fino al 30/09/2026');
  });
});

describe('filtri degli interventi', () => {
  const records = [
    { id: 'a', date: '2025-05-10', category: 'gomme', title: 'Gomme estive', workshop: 'Gommista Bianchi', notes: null },
    { id: 'b', date: '2026-03-15', category: 'tagliando', title: 'Tagliando', workshop: 'Officina Rossi', notes: 'Pastiglie ok' },
    { id: 'c', date: '2026-10-01', category: 'freni', title: 'Pastiglie anteriori', workshop: 'Officina Rossi', notes: null },
  ] as const;
  const label = (key: string) => ({ gomme: 'Gomme', tagliando: 'Tagliando', freni: 'Freni' })[key] ?? key;
  const ids = (list: readonly { id: string }[]) => list.map((r) => r.id);

  it('senza filtri: tutti', () => {
    expect(ids(filterServices(records, NO_SERVICE_FILTERS, label))).toEqual(['a', 'b', 'c']);
    expect(serviceFiltersActive(NO_SERVICE_FILTERS)).toBe(false);
    expect(serviceFiltersActive({ ...NO_SERVICE_FILTERS, query: '  ' })).toBe(false);
  });

  it('cerca in descrizione, officina, note e nome della categoria', () => {
    expect(ids(filterServices(records, { ...NO_SERVICE_FILTERS, query: 'pastiglie' }, label))).toEqual(['b', 'c']);
    expect(ids(filterServices(records, { ...NO_SERVICE_FILTERS, query: 'bianchi' }, label))).toEqual(['a']);
    expect(ids(filterServices(records, { ...NO_SERVICE_FILTERS, query: 'freni' }, label))).toEqual(['c']);
  });

  it('anno, periodo e categoria si combinano con la ricerca', () => {
    expect(ids(filterServices(records, { ...NO_SERVICE_FILTERS, year: '2026' }, label))).toEqual(['b', 'c']);
    const spring = { from: '2026-03-01', to: '2026-09-30' } as const;
    expect(ids(filterServices(records, { ...NO_SERVICE_FILTERS, period: spring }, label))).toEqual(['b']);
    expect(ids(filterServices(records, { ...NO_SERVICE_FILTERS, period: { from: '2026-01-01', to: null } }, label))).toEqual(['b', 'c']);
    expect(ids(filterServices(records, { ...NO_SERVICE_FILTERS, query: 'rossi', category: 'freni' }, label))).toEqual(['c']);
  });

  it('il collaudo del serbatoio GPL sta nel filtro «Impianto GPL», come nei Costi (P86)', () => {
    const gpl = [
      { ...records[0], id: 'collaudo', category: 'serbatoio_gpl' as (typeof records)[number]['category'] },
      { ...records[1], id: 'filtro', category: 'impianto_gpl' as (typeof records)[number]['category'] },
      records[2],
    ];
    expect([...new Set(gpl.map((r) => serviceFilterCategory(r.category)))]).toEqual(['impianto_gpl', records[2].category]);
    expect(ids(filterServices(gpl, { ...NO_SERVICE_FILTERS, category: 'impianto_gpl' }, label))).toEqual(['collaudo', 'filtro']);
  });

  it('trova anche i lavori spuntati (v1.1): "filtro aria" trova il tagliando', () => {
    const withJobs = [
      { ...records[0], jobNames: [] },
      { ...records[1], jobNames: ['Tagliando', 'Olio motore e filtro', 'Filtro aria'] },
      { ...records[2], jobNames: ['Pastiglie freni anteriori'] },
    ];
    expect(ids(filterServices(withJobs, { ...NO_SERVICE_FILTERS, query: 'filtro aria' }, label))).toEqual(['b']);
    expect(ids(filterServices(withJobs, { ...NO_SERVICE_FILTERS, query: 'FILTRO' }, label))).toEqual(['b']);
    // Senza jobNames (vecchi elenchi) la ricerca funziona come prima.
    expect(ids(filterServices(records, { ...NO_SERVICE_FILTERS, query: 'filtro' }, label))).toEqual([]);
  });

  it('jobsFound: i lavori trovati che non si leggono già nel titolo', () => {
    const jobs = ['Tagliando', 'Olio motore e filtro', 'Filtro aria'];
    expect(jobsFound('filtro aria', 'Tagliando', jobs)).toEqual(['Filtro aria']);
    expect(jobsFound('filtro', 'Tagliando', jobs)).toEqual(['Olio motore e filtro', 'Filtro aria']);
    expect(jobsFound('aria', 'Tagliando', jobs)).toEqual(['Filtro aria']);
    expect(jobsFound('tagliando', 'Tagliando', jobs)).toEqual([]);
    expect(jobsFound('', 'Tagliando', jobs)).toEqual([]);
    expect(jobsFound('olio', 'Tagliando + Olio motore e filtro', jobs)).toEqual([]);
    expect(jobsFound('freni', 'Tagliando', jobs)).toEqual([]);
    // La parola è già nel titolo: niente "Comprende", anche se un lavoro la contiene (09/12/2026).
    expect(jobsFound('tagliando', 'Tagliando', ['Tagliando: controlli generali e impianto GPL'])).toEqual([]);
  });
});

describe('filtri dei rifornimenti', () => {
  const entries = [
    { id: 'a', date: '2025-12-01', fuel: 'gpl', station: 'Esso via Roma', notes: null },
    { id: 'b', date: '2026-01-10', fuel: 'benzina', station: 'Q8', notes: 'Autostrada' },
    { id: 'c', date: '2026-02-10', fuel: 'gpl', station: 'Esso via Roma', notes: null },
  ] as const;
  const ids = (list: readonly { id: string }[]) => list.map((r) => r.id);

  it('cerca in distributore e note; anno e carburante', () => {
    expect(ids(filterFuel(entries, { ...NO_FUEL_FILTERS, query: 'esso' }))).toEqual(['a', 'c']);
    expect(ids(filterFuel(entries, { ...NO_FUEL_FILTERS, query: 'autostrada' }))).toEqual(['b']);
    expect(ids(filterFuel(entries, { ...NO_FUEL_FILTERS, year: '2026', fuel: 'gpl' }))).toEqual(['c']);
    expect(fuelFiltersActive(NO_FUEL_FILTERS)).toBe(false);
    expect(fuelFiltersActive({ ...NO_FUEL_FILTERS, fuel: 'gpl' })).toBe(true);
  });
});

describe('noteSnippet', () => {
  const notes = 'Cambiate le pastiglie anteriori, controllare i dischi al prossimo giro';

  it('mostra il pezzo di nota con la parola cercata', () => {
    expect(noteSnippet('dischi', notes, ['Tagliando'], 15)).toBe('…controllare i dischi al prossimo…');
  });

  it('niente se la parola si legge già nella riga', () => {
    expect(noteSnippet('dischi', notes, ['Dischi freni'])).toBeNull();
  });

  it('niente senza ricerca, senza note o se la parola non è nelle note', () => {
    expect(noteSnippet('', notes, [])).toBeNull();
    expect(noteSnippet('dischi', null, [])).toBeNull();
    expect(noteSnippet('cinghia', notes, [])).toBeNull();
  });

  it('nota corta: intera, senza puntini, anche con accenti e a capo', () => {
    expect(noteSnippet('perche', 'Perché\nrumore', [])).toBe('Perché rumore');
  });
});
