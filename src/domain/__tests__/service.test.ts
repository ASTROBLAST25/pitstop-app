/**
 * Test della logica degli interventi: importi in euro, validazione del modulo,
 * suggerimenti delle officine, raggruppamento per anno (SPEC.md §4.1 fase 2, §5.2, §11).
 */
import { formatEuro, parseEuroInput } from '../format';
import {
  filterWorkshopSuggestions,
  groupByYear,
  validateServiceDraft,
  type ServiceDraft,
} from '../service';

describe('importi in euro', () => {
  it.each([
    ['45', 4500],
    ['45,5', 4550],
    ['45,50', 4550],
    ['45.50', 4550],
    ['1.5', 150],
    ['1.500', 150000],
    ['1.234,56', 123456],
    ['1.234.567', 123456700],
    ['€ 12', 1200],
    [' 0 ', 0],
  ])('"%s" → %i centesimi', (text, expected) => {
    expect(parseEuroInput(text)).toBe(expected);
  });

  it.each(['', 'abc', '-5', '1,2,3', '12,345', '1234.567', '1.23,4', '12.3.4'])('"%s" non è valido', (text) => {
    expect(parseEuroInput(text)).toBeNull();
  });

  it('mostra gli importi in formato italiano', () => {
    expect(formatEuro(123456)).toBe('1.234,56\u00A0€');
    expect(formatEuro(5)).toBe('0,05\u00A0€');
    expect(formatEuro(28000)).toBe('280,00\u00A0€');
  });
});

const DRAFT: ServiceDraft = {
  date: '2026-11-20',
  kmText: '192.500',
  category: 'tagliando',
  title: '',
  workshop: '  Officina Rossi ',
  costText: '280',
  notes: '',
};

describe('modulo intervento', () => {
  it('accetta un intervento valido e usa la categoria come descrizione se vuota', () => {
    const result = validateServiceDraft(DRAFT, { today: '2026-12-07' });
    expect(result).toEqual({
      ok: true,
      value: {
        date: '2026-11-20',
        km: 192500,
        category: 'tagliando',
        title: 'Tagliando',
        workshop: 'Officina Rossi',
        costCents: 28000,
        notes: null,
      },
    });
  });

  it('il costo è facoltativo', () => {
    const result = validateServiceDraft({ ...DRAFT, costText: ' ' }, { today: '2026-12-07' });
    expect(result.ok && result.value.costCents).toBeNull();
  });

  it('segnala data futura, km mancanti, categoria mancante e importo non valido', () => {
    const result = validateServiceDraft(
      { ...DRAFT, date: '2026-12-08', kmText: '', category: null, costText: '12,345' },
      { today: '2026-12-07' },
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(Object.keys(result.errors).sort()).toEqual(['category', 'costText', 'date', 'kmText']);
    }
  });

  it('rifiuta importi enormi (errori di battitura)', () => {
    const result = validateServiceDraft({ ...DRAFT, costText: '250000' }, { today: '2026-12-07' });
    expect(result.ok).toBe(false);
  });
});

describe('suggerimenti delle officine', () => {
  const known = ['Officina Rossi', 'Gommista Bianchi', 'Carrozzeria Verdi', 'Elettrauto Rossini'];

  it('filtrano per testo contenuto, senza badare alle maiuscole', () => {
    expect(filterWorkshopSuggestions(known, 'ross')).toEqual(['Officina Rossi', 'Elettrauto Rossini']);
  });

  it('non propongono quella già scritta per intero', () => {
    expect(filterWorkshopSuggestions(known, 'officina rossi')).toEqual([]);
  });

  it('con il campo vuoto propongono le più recenti, fino al limite', () => {
    expect(filterWorkshopSuggestions(known, '', 2)).toEqual(['Officina Rossi', 'Gommista Bianchi']);
  });
});

describe('raggruppamento per anno', () => {
  it('raggruppa dal più recente e somma i costi indicati', () => {
    const sections = groupByYear([
      { date: '2026-11-20', costCents: 28000 },
      { date: '2026-03-01', costCents: null },
      { date: '2025-06-10', costCents: 32000 },
    ]);
    expect(sections.map((s) => [s.year, s.data.length, s.totalCents])).toEqual([
      ['2026', 2, 28000],
      ['2025', 1, 32000],
    ]);
  });
});
