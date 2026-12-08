/**
 * Scelta del tema (v1.1, SPEC.md §10 Tema, P33): come il telefono, sempre chiaro o sempre scuro.
 * La scelta è di questo telefono: non va nei backup.
 */

export type ThemePreference = 'sistema' | 'chiaro' | 'scuro';

export const THEME_PREFERENCES: readonly ThemePreference[] = ['sistema', 'chiaro', 'scuro'];

export const DEFAULT_THEME_PREFERENCE: ThemePreference = 'sistema';

export const THEME_OPTIONS: readonly { value: ThemePreference; label: string }[] = [
  { value: 'sistema', label: 'Come il telefono' },
  { value: 'chiaro', label: 'Chiaro' },
  { value: 'scuro', label: 'Scuro' },
];

/** Valore salvato → scelta valida; qualsiasi altra cosa (vuoto, vecchio, rovinato) = come il telefono. */
export function parseThemePreference(value: unknown): ThemePreference {
  return THEME_PREFERENCES.includes(value as ThemePreference) ? (value as ThemePreference) : DEFAULT_THEME_PREFERENCE;
}

/** Valore da passare ad Appearance.setColorScheme di React Native. */
export function colorSchemeOverride(preference: ThemePreference): 'auto' | 'light' | 'dark' {
  switch (preference) {
    case 'chiaro':
      return 'light';
    case 'scuro':
      return 'dark';
    default:
      return 'auto';
  }
}

/** Sottotitolo della riga "Tema" nelle Impostazioni. */
export function describeThemePreference(preference: ThemePreference): string {
  switch (preference) {
    case 'chiaro':
      return 'Sempre chiaro';
    case 'scuro':
      return 'Sempre scuro';
    default:
      return 'Come il telefono: chiaro o scuro';
  }
}
