import { validateDoneKm } from '../deadline';
import { categoryInfo, isDeadlineJobCategory } from '../service';

describe('Revisione e collaudo del serbatoio come interventi (P82)', () => {
  test('icona e colore della loro scadenza; il collaudo nel gruppo «Impianto GPL», come nei Costi (P86)', () => {
    expect(categoryInfo('revisione')).toMatchObject({ label: 'Revisione', icon: 'fact_check', accent: 'purple' });
    expect(categoryInfo('serbatoio_gpl')).toMatchObject({ label: 'Impianto GPL', icon: 'propane_tank', accent: 'sky' });
    expect(categoryInfo('chiave-sconosciuta').label).toBe('Altro');
  });

  test('solo revisione e serbatoio GPL', () => {
    expect(isDeadlineJobCategory('revisione')).toBe(true);
    expect(isDeadlineJobCategory('serbatoio_gpl')).toBe(true);
    expect(isDeadlineJobCategory('bollo')).toBe(false);
    expect(isDeadlineJobCategory('altro')).toBe(false);
  });

  test('i km di «Segna come fatta» sono obbligatori e validi', () => {
    expect(validateDoneKm('')).toEqual({ ok: false, error: 'Inserisci i km del contachilometri.' });
    expect(validateDoneKm('   ')).toEqual({ ok: false, error: 'Inserisci i km del contachilometri.' });
    expect(validateDoneKm('12a')).toEqual({ ok: false, error: 'Km non validi: scrivi solo numeri, es. 193000.' });
    expect(validateDoneKm('3000000')).toEqual({ ok: false, error: 'Km non validi: scrivi solo numeri, es. 193000.' });
    expect(validateDoneKm('120.500')).toEqual({ ok: true, km: 120500 });
    expect(validateDoneKm('0')).toEqual({ ok: true, km: 0 });
  });
});
