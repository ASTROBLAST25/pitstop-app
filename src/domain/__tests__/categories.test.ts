/** Categorie dell'utente (v1.1, SPEC.md P36): nome, icona, ordine nei moduli. */
import {
  CUSTOM_CATEGORY_ICONS,
  describeCategoryUse,
  isCustomCategoryIcon,
  validateCategoryDraft,
} from '../categories';
import { costCategoryLabel, isCostCategory } from '../costs';
import {
  allCategories,
  categoryIcon,
  categoryLabel,
  isServiceCategory,
  setCustomCategories,
  SERVICE_CATEGORIES,
} from '../service';

const custom = (id: string, name: string, icon = 'label') => ({ id, name, icon });

afterEach(() => setCustomCategories([], isCustomCategoryIcon));

describe('elenco delle categorie', () => {
  test('senza categorie tue: quelle già pronte, "Altro" per ultima', () => {
    expect(allCategories().map((c) => c.key)).toEqual(SERVICE_CATEGORIES.map((c) => c.key));
  });

  test('le tue vanno prima di "Altro", in ordine di nome', () => {
    setCustomCategories([custom('c_2', 'parcheggio'), custom('c_1', 'Lavaggio', 'local_car_wash')], isCustomCategoryIcon);
    const keys = allCategories().map((c) => c.key);
    expect(keys.slice(-3)).toEqual(['c_1', 'c_2', 'altro']);
    expect(allCategories().filter((c) => c.custom).map((c) => c.label)).toEqual(['Lavaggio', 'parcheggio']);
    expect(categoryLabel('c_1')).toBe('Lavaggio');
    expect(categoryIcon('c_1')).toBe('local_car_wash');
    expect(isServiceCategory('c_1')).toBe(true);
    expect(isCostCategory('c_1')).toBe(true);
    expect(costCategoryLabel('c_1')).toBe('Lavaggio');
  });

  test('le schermate possono passare i nomi aggiornati (React Compiler)', () => {
    setCustomCategories([custom('c_1', 'Lavaggio')], isCustomCategoryIcon);
    expect(costCategoryLabel('c_1', () => 'Lavaggi')).toBe('Lavaggi');
    // Carburante e le scadenze hanno il loro nome fisso.
    expect(costCategoryLabel('carburante', () => 'Lavaggi')).toBe('Carburante');
  });

  test('icona sconosciuta → etichetta; chiave sconosciuta → Altro; righe senza "c_" ignorate', () => {
    setCustomCategories([custom('c_1', 'Lavaggio', 'icona_del_futuro'), custom('x_2', 'Strana')], isCustomCategoryIcon);
    expect(categoryIcon('c_1')).toBe('label');
    expect(categoryLabel('c_9')).toBe('Altro');
    expect(isServiceCategory('c_9')).toBe(false);
    expect(isCostCategory('c_9')).toBe(false);
    expect(allCategories().some((c) => c.label === 'Strana')).toBe(false);
  });
});

describe('modulo della categoria', () => {
  test('nome ripulito dagli spazi e icona valida', () => {
    expect(validateCategoryDraft({ name: '  Lavaggio   auto ', icon: 'local_car_wash' })).toEqual({
      ok: true,
      value: { name: 'Lavaggio auto', icon: 'local_car_wash' },
    });
  });

  test('nome obbligatorio, al massimo 30 caratteri, icona tra quelle proposte', () => {
    const result = validateCategoryDraft({ name: '   ', icon: 'non_esiste' });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.name).toBe('Scrivi il nome della categoria.');
      expect(result.errors.icon).toBe("Scegli un'icona.");
    }
    const long = validateCategoryDraft({ name: 'x'.repeat(31), icon: 'label' });
    expect(long.ok).toBe(false);
  });

  test('niente doppioni, senza badare a maiuscole e accenti, nemmeno con quelle già pronte', () => {
    setCustomCategories([custom('c_1', 'Lavaggio')], isCustomCategoryIcon);
    const twin = validateCategoryDraft({ name: 'LAVAGGIO', icon: 'label' });
    expect(twin.ok ? null : twin.errors.name).toBe('Hai già una categoria con questo nome.');
    const builtIn = validateCategoryDraft({ name: 'gomme', icon: 'label' });
    expect(builtIn.ok ? null : builtIn.errors.name).toBe('"Gomme" c\'è già tra le categorie pronte.');
    const accent = validateCategoryDraft({ name: 'Altrò', icon: 'label' });
    expect(accent.ok).toBe(false);
    // Rinominare la stessa categoria (anche solo le maiuscole) va bene.
    expect(validateCategoryDraft({ name: 'lavaggio', icon: 'label' }, 'c_1').ok).toBe(true);
  });

  test('tutte le icone proposte sono riconosciute', () => {
    expect(CUSTOM_CATEGORY_ICONS.every(isCustomCategoryIcon)).toBe(true);
    expect(new Set(CUSTOM_CATEGORY_ICONS).size).toBe(CUSTOM_CATEGORY_ICONS.length);
  });

  test('testo di quanti interventi e piani la usano', () => {
    expect(describeCategoryUse(0, 0)).toBe('nessun intervento o piano');
    expect(describeCategoryUse(1, 0)).toBe('1 intervento');
    expect(describeCategoryUse(3, 1)).toBe('3 interventi e 1 piano');
    expect(describeCategoryUse(0, 2)).toBe('2 piani');
  });
});
