/** Scelta del tema (v1.1, SPEC.md §10, P33). */
import {
  colorSchemeOverride,
  DEFAULT_THEME_PREFERENCE,
  describeThemePreference,
  parseThemePreference,
  THEME_OPTIONS,
} from '../theme';

test('le tre scelte: Chiaro, Scuro, Di sistema (predefinita)', () => {
  expect(THEME_OPTIONS.map((o) => o.label)).toEqual(['Chiaro', 'Scuro', 'Di sistema']);
  expect(DEFAULT_THEME_PREFERENCE).toBe('sistema');
});

test('valore salvato: solo le tre scelte valgono, il resto segue il telefono', () => {
  expect(parseThemePreference('chiaro')).toBe('chiaro');
  expect(parseThemePreference('scuro')).toBe('scuro');
  expect(parseThemePreference('sistema')).toBe('sistema');
  expect(parseThemePreference(null)).toBe('sistema');
  expect(parseThemePreference('dark')).toBe('sistema');
  expect(parseThemePreference(1)).toBe('sistema');
});

test('valore per React Native', () => {
  expect(colorSchemeOverride('sistema')).toBe('auto');
  expect(colorSchemeOverride('chiaro')).toBe('light');
  expect(colorSchemeOverride('scuro')).toBe('dark');
});

test('testo nelle Impostazioni', () => {
  expect(describeThemePreference('sistema')).toBe('Di sistema: chiaro o scuro');
  expect(describeThemePreference('chiaro')).toBe('Sempre chiaro');
  expect(describeThemePreference('scuro')).toBe('Sempre scuro');
});
