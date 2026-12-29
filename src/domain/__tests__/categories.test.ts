/** Categorie (v1.1, SPEC.md P36 e P38): nome, icona, colore, ordine nei moduli, categorie nascoste. */
import { iconToStore, PLAN_ITEM_ICONS, planIcon } from '@/theme/accents';

import {
  builtInChanges,
  CATEGORY_ICON_GROUPS,
  CUSTOM_CATEGORY_ICONS,
  DEFAULT_CATEGORY_ICON,
  describeCategoryUse,
  firstFreeAccent,
  iconLabel,
  isCustomCategoryIcon,
  isOfferedCategoryIcon,
  OFFERED_CATEGORY_ICONS,
  RETIRED_CATEGORY_ICONS,
  validateCategoryDraft,
} from '../categories';
import { costCategoryLabel, isCostCategory } from '../costs';
import {
  allCategories,
  categoryIcon,
  categoryLabel,
  categoryInfo,
  isServiceCategory,
  MOTOR_JOBS,
  resolveCategories,
  setCategoryData,
  SERVICE_CATEGORIES,
  visibleCategories,
  type StoredBuiltInCategory,
  type StoredCustomCategory,
} from '../service';

const custom = (id: string, name: string, icon = 'label', color: string | null = null): StoredCustomCategory => ({
  id,
  name,
  icon,
  color,
});
const setCustomCategories = (list: StoredCustomCategory[], builtIn: StoredBuiltInCategory[] = []) =>
  setCategoryData({ custom: list, builtIn }, isCustomCategoryIcon);

afterEach(() => setCustomCategories([]));

describe('elenco delle categorie', () => {
  test('senza categorie tue: quelle già pronte, "Altro" per ultima', () => {
    expect(allCategories().map((c) => c.key)).toEqual(SERVICE_CATEGORIES.map((c) => c.key));
  });

  test('le tue vanno prima di "Altro", in ordine di nome', () => {
    setCustomCategories([custom('c_2', 'parcheggio'), custom('c_1', 'Lavaggio', 'local_car_wash')]);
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
    setCustomCategories([custom('c_1', 'Lavaggio')]);
    expect(costCategoryLabel('c_1', () => 'Lavaggi')).toBe('Lavaggi');
    // Carburante e le scadenze hanno il loro nome fisso.
    expect(costCategoryLabel('carburante', () => 'Lavaggi')).toBe('Carburante');
  });

  test('icona sconosciuta → etichetta; chiave sconosciuta → Altro; righe senza "c_" ignorate', () => {
    setCustomCategories([custom('c_1', 'Lavaggio', 'icona_del_futuro'), custom('x_2', 'Strana')]);
    expect(categoryIcon('c_1')).toBe('label');
    expect(categoryLabel('c_9')).toBe('Altro');
    expect(isServiceCategory('c_9')).toBe(false);
    expect(isCostCategory('c_9')).toBe(false);
    expect(allCategories().some((c) => c.label === 'Strana')).toBe(false);
  });
});

describe('modulo della categoria', () => {
  test('nome ripulito dagli spazi e icona valida', () => {
    expect(validateCategoryDraft({ name: '  Lavaggio   auto ', icon: 'local_car_wash', color: 'teal' })).toEqual({
      ok: true,
      value: { name: 'Lavaggio auto', icon: 'local_car_wash', color: 'teal' },
    });
  });

  test('nome obbligatorio, al massimo 30 caratteri, icona tra quelle proposte', () => {
    const result = validateCategoryDraft({ name: '   ', icon: 'non_esiste', color: 'rosso' as 'blue' });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.name).toBe('Scrivi il nome del gruppo.');
      expect(result.errors.icon).toBe("Scegli un'icona.");
      expect(result.errors.color).toBe('Scegli un colore.');
    }
    const long = validateCategoryDraft({ name: 'x'.repeat(31), icon: 'label', color: null });
    expect(long.ok).toBe(false);
  });

  test('niente doppioni, senza badare a maiuscole e accenti, nemmeno con quelle già pronte', () => {
    setCustomCategories([custom('c_1', 'Lavaggio')]);
    const twin = validateCategoryDraft({ name: 'LAVAGGIO', icon: 'label', color: null });
    expect(twin.ok ? null : twin.errors.name).toBe('Hai già un gruppo con questo nome.');
    const builtIn = validateCategoryDraft({ name: 'gomme', icon: 'label', color: null });
    expect(builtIn.ok ? null : builtIn.errors.name).toBe('«Gomme» c\'è già tra i gruppi pronti.');
    const accent = validateCategoryDraft({ name: 'Altrò', icon: 'label', color: null });
    expect(accent.ok).toBe(false);
    // Rinominare la stessa categoria (anche solo le maiuscole) va bene.
    expect(validateCategoryDraft({ name: 'lavaggio', icon: 'label', color: null }, 'c_1').ok).toBe(true);
  });

  test('tutte le icone proposte sono riconosciute, nei 4 gruppi scelti, senza doppioni', () => {
    expect(CUSTOM_CATEGORY_ICONS.every(isCustomCategoryIcon)).toBe(true);
    expect(new Set(CUSTOM_CATEGORY_ICONS).size).toBe(CUSTOM_CATEGORY_ICONS.length);
    expect(CUSTOM_CATEGORY_ICONS).toHaveLength(124);
    expect(CATEGORY_ICON_GROUPS.map((g) => g.title)).toEqual([
      "Parti dell'auto",
      'Pulizia e cura',
      'Documenti e pagamenti',
      'Viaggi e accessori',
    ]);
    expect(DEFAULT_CATEGORY_ICON).toBe('label');
    expect(iconLabel('local_car_wash')).toBe('Autolavaggio');
  });

  test('25 icone tolte dalle scelte il 10/12/2026, 12 il 28/12 e 4 il 29/12: restano valide per chi le ha già', () => {
    expect(OFFERED_CATEGORY_ICONS).toHaveLength(83);
    expect(RETIRED_CATEGORY_ICONS).toHaveLength(41);
    for (const { icon } of RETIRED_CATEGORY_ICONS) {
      expect([icon, isOfferedCategoryIcon(icon)]).toEqual([icon, false]);
      expect([icon, isCustomCategoryIcon(icon)]).toEqual([icon, true]);
    }
    // Scelte dall'utente: via la moto, la bici, il campeggio, la neve; resta il meccanico.
    expect(isOfferedCategoryIcon('two_wheeler')).toBe(false);
    expect(isOfferedCategoryIcon('downhill_skiing')).toBe(false);
    expect(isOfferedCategoryIcon('engineering')).toBe(true);
    expect(iconLabel('camping')).toBe('Campeggio');
    // Un gruppo che aveva un'icona tolta si salva ancora.
    expect(validateCategoryDraft({ name: 'Viaggi', icon: 'luggage', color: 'blue' }).ok).toBe(true);
  });

  test('le 5 icone aggiunte il 27/12/2026 si scelgono, tra le parti dell\'auto', () => {
    const parts = CATEGORY_ICON_GROUPS[0].icons.map((i) => i.icon);
    for (const icon of ['engine', 'brake_disc', 'spark_plug', 'tune', 'car_battery'] as const) expect(parts).toContain(icon);
    expect(iconLabel('engine')).toBe('Motore');
    expect(validateCategoryDraft({ name: 'Cinghie', icon: 'engine', color: 'blue' }).ok).toBe(true);
  });

  test('finestrino, portiera, fari e sedile dell\'auto al posto di finestra, porta, torcia e sedile d\'aereo (29/12/2026)', () => {
    expect(['car_window', 'car_door', 'headlight', 'car_seat'].filter(isOfferedCategoryIcon)).toHaveLength(4);
    expect(['window', 'door_front', 'highlight', 'airline_seat_recline_normal'].filter(isOfferedCategoryIcon)).toEqual([]);
    expect(iconLabel('car_door')).toBe('Portiere');
  });

  test('le 10 icone aggiunte il 29/12/2026 (P122) si scelgono, nel gruppo giusto', () => {
    const inGroup = (i: number) => CATEGORY_ICON_GROUPS[i].icons.map((x) => x.icon);
    expect(inGroup(0)).toEqual(expect.arrayContaining(['side_mirror', 'seat_belt', 'colors', 'minor_crash']));
    expect(inGroup(2)).toEqual(expect.arrayContaining(['percent', 'event_repeat']));
    expect(inGroup(3)).toEqual(expect.arrayContaining(['parking_meter', 'garage', 'road', 'speed_camera']));
  });

  test('28/12/2026: disegni nuovi tra le scelte; quelli di prima restano validi per chi li ha scelti', () => {
    for (const icon of ['oil_can', 'shock_absorber', 'steering_wheel', 'windshield_wiper', 'muffler']) {
      expect([icon, isOfferedCategoryIcon(icon)]).toEqual([icon, true]);
    }
    for (const icon of ['oil_barrel', 'stop_circle', 'bolt', 'compress', 'mop', 'savings'] as const) {
      expect([icon, isOfferedCategoryIcon(icon)]).toEqual([icon, false]);
      expect(planIcon({ category: 'olio_filtri', templateItemKey: 'olio', icon })).toBe(icon);
    }
    expect(planIcon({ category: 'freni', templateItemKey: 'pastiglie' })).toBe('brake_pad');
    expect(categoryIcon('freni')).toBe('brake_disc');
    // Nessun nome doppio: TalkBack deve distinguerle.
    const labels = CATEGORY_ICON_GROUPS.flatMap((g) => g.icons.map((i) => i.label));
    expect(new Set(labels).size).toBe(labels.length);
  });

  test('i lavori del «Motore» spuntati senza scadenza hanno la stessa icona della voce consigliata', () => {
    for (const key of ['candele', 'distribuzione'] as const) expect(MOTOR_JOBS[key].icon).toBe(PLAN_ITEM_ICONS[key]);
  });

  test('le 24 icone della prima versione ci sono ancora (le categorie create prima le ritrovano)', () => {
    const first = ['label', 'build', 'handyman', 'engineering', 'car_repair', 'directions_car', 'local_car_wash',
      'cleaning_services', 'ac_unit', 'air', 'water_drop', 'oil_barrel', 'tire_repair', 'battery_charging_full',
      'electrical_services', 'lightbulb', 'speed', 'key', 'shield', 'local_parking', 'toll', 'receipt_long',
      'music_note', 'star'];
    expect(first.filter((icon) => !isCustomCategoryIcon(icon))).toEqual([]);
  });

  test('testo di quanti interventi e piani la usano', () => {
    expect(describeCategoryUse(0, 0)).toBe('nessun intervento o lavoro');
    expect(describeCategoryUse(1, 0)).toBe('1 intervento');
    expect(describeCategoryUse(3, 1)).toBe('3 interventi e 1 lavoro');
    expect(describeCategoryUse(0, 2)).toBe('2 lavori');
  });
});

describe('colori (P38)', () => {
  test('una categoria nuova prende il primo colore libero tra le tue; se sono tutti usati, il meno usato', () => {
    expect(firstFreeAccent([])).toBe('blue');
    expect(firstFreeAccent(['blue', null, 'teal'])).toBe('sky');
    const all = ['blue', 'sky', 'teal', 'olive', 'brown', 'pink', 'purple', 'indigo', 'slate'] as const;
    expect(firstFreeAccent([...all, 'blue', 'sky'])).toBe('teal');
  });

  test('colore delle tue categorie; sconosciuto o mancante → grigio', () => {
    setCustomCategories([custom('c_1', 'Lavaggio', 'label', 'pink'), custom('c_2', 'Vecchia', 'label', 'arcobaleno')]);
    expect(categoryInfo('c_1').accent).toBe('pink');
    expect(categoryInfo('c_2').accent).toBeNull();
  });
});

describe('categorie già pronte cambiate dall\'utente (P38)', () => {
  const pref = (key: string, change: Partial<StoredBuiltInCategory>): StoredBuiltInCategory => ({
    key,
    icon: null,
    color: null,
    hidden: false,
    ...change,
  });

  test('icona e colore scelti; quelli sconosciuti valgono come all\'inizio', () => {
    setCustomCategories([], [pref('freni', { icon: 'warning', color: 'teal' }), pref('gomme', { icon: 'icona_del_futuro', color: 'x' })]);
    expect(categoryInfo('freni')).toMatchObject({ label: 'Freni', icon: 'warning', accent: 'teal', iconChosen: true });
    expect(categoryInfo('gomme')).toMatchObject({ icon: 'tire_repair', accent: 'slate', iconChosen: false });
    expect(categoryInfo('tagliando')).toMatchObject({ icon: 'build', accent: 'blue', iconChosen: false, hidden: false });
  });

  test("l'icona è di ogni lavoro: la sua, se no quella della voce consigliata, se no quella del gruppo", () => {
    expect(planIcon({ category: 'olio_filtri', templateItemKey: 'candele' })).toBe('spark_plug');
    expect(planIcon({ category: 'olio_filtri', templateItemKey: 'filtro-aria' })).toBe('air');
    expect(planIcon({ category: 'olio_filtri', templateItemKey: null })).toBe('engine');
    // L'icona cambiata a un gruppo non vale più per i suoi lavori (v1.1, «Gruppi»)…
    setCustomCategories([], [pref('olio_filtri', { icon: 'filter_alt' })]);
    expect(planIcon({ category: 'olio_filtri', templateItemKey: 'filtro-aria' })).toBe('air');
    // …tranne per quelli senza voce consigliata, che non hanno un'icona propria.
    expect(planIcon({ category: 'olio_filtri', templateItemKey: null })).toBe('filter_alt');
    setCustomCategories([custom('c_1', 'Accensione', 'electric_bolt')]);
    expect(planIcon({ category: 'c_1', templateItemKey: 'candele' })).toBe('spark_plug');
    expect(planIcon({ category: 'c_1', templateItemKey: null })).toBe('electric_bolt');
    // Quella scelta per il lavoro vale sopra tutto; una sconosciuta vale come quella di partenza.
    expect(planIcon({ category: 'c_1', templateItemKey: 'candele', icon: 'local_car_wash' })).toBe('local_car_wash');
    expect(planIcon({ category: 'olio_filtri', templateItemKey: 'candele', icon: 'stop_circle' })).toBe('stop_circle');
    expect(planIcon({ category: 'olio_filtri', templateItemKey: 'candele', icon: 'icona_del_futuro' })).toBe('spark_plug');
  });

  test("iconToStore: null se è l'icona di partenza, così il lavoro segue la sua voce o il suo gruppo", () => {
    expect(iconToStore('spark_plug', { category: 'olio_filtri', templateItemKey: 'candele' })).toBeNull();
    expect(iconToStore('electric_bolt', { category: 'olio_filtri', templateItemKey: 'candele' })).toBe('electric_bolt');
    expect(iconToStore('tire_repair', { category: 'gomme', templateItemKey: null })).toBeNull();
    // Spostando "Batteria" (icona del gruppo Batteria) in Altro, tiene la sua icona.
    expect(iconToStore('car_battery', { category: 'altro', templateItemKey: null })).toBe('car_battery');
  });

  test('nessun gruppo è più nascosto (v1.1): anche quelli nascosti prima tornano nei moduli', () => {
    setCustomCategories([], [pref('impianto_gpl', { hidden: true }), pref('altro', { hidden: true })]);
    expect(categoryInfo('impianto_gpl').hidden).toBe(false);
    expect(categoryInfo('altro').hidden).toBe(false);
    expect(allCategories().map((c) => c.key)).toContain('impianto_gpl');
    expect(visibleCategories(allCategories()).map((c) => c.key)).toContain('impianto_gpl');
    expect(isServiceCategory('impianto_gpl')).toBe(true);
    // Il nome di una nascosta resta occupato.
    const twin = validateCategoryDraft({ name: 'Impianto gpl', icon: 'label', color: null });
    expect(twin.ok).toBe(false);
  });

  test('si salva solo quello che cambia: icona e colore di partenza → null', () => {
    expect(builtInChanges('freni', { icon: 'brake_disc', color: 'pink' })).toEqual({ ok: true, value: { icon: null, color: null } });
    expect(builtInChanges('freni', { icon: 'electric_bolt', color: 'teal' })).toEqual({
      ok: true,
      value: { icon: 'electric_bolt', color: 'teal' },
    });
    // Altro parte grigio: il grigio è "com'era".
    expect(builtInChanges('altro', { icon: 'more_horiz', color: null })).toEqual({ ok: true, value: { icon: null, color: null } });
    expect(builtInChanges('freni', { icon: 'non_esiste', color: null }).ok).toBe(false);
  });

  test('resolveCategories è la stessa regola per app e widget', () => {
    const { builtIn, custom: mine } = resolveCategories(
      { custom: [custom('c_1', 'Lavaggio', 'local_car_wash', 'sky')], builtIn: [pref('freni', { color: 'olive' })] },
      isCustomCategoryIcon,
    );
    expect(builtIn.find((c) => c.key === 'freni')?.accent).toBe('olive');
    expect(mine.map((c) => [c.key, c.accent, c.iconChosen])).toEqual([['c_1', 'sky', true]]);
  });
});
