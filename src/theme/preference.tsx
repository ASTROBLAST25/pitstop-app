/**
 * Scelta del tema (SPEC.md §10, P33): legge la scelta salvata all'avvio e la applica a tutta l'app
 * con Appearance.setColorScheme. Su Android cambia anche i colori delle finestre native (es. il
 * calendario delle date). Finché la scelta non è letta, la schermata iniziale resta: niente
 * lampo del tema sbagliato.
 */
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { Appearance } from 'react-native';

import { useDb } from '@/db/provider';
import { getSetting, setSetting, SETTING_KEYS } from '@/db/settings';
import { colorSchemeOverride, DEFAULT_THEME_PREFERENCE, parseThemePreference, type ThemePreference } from '@/domain/theme';

interface ThemePreferenceApi {
  loaded: boolean;
  preference: ThemePreference;
  setPreference: (preference: ThemePreference) => Promise<void>;
}

const ThemePreferenceContext = createContext<ThemePreferenceApi | null>(null);

function apply(preference: ThemePreference) {
  Appearance.setColorScheme(colorSchemeOverride(preference));
}

export function ThemePreferenceProvider({ children }: { children: ReactNode }) {
  const db = useDb();
  const [state, setState] = useState<{ loaded: boolean; preference: ThemePreference }>({
    loaded: false,
    preference: DEFAULT_THEME_PREFERENCE,
  });

  useEffect(() => {
    let active = true;
    getSetting<unknown>(db, SETTING_KEYS.themePreference)
      .then((value) => parseThemePreference(value))
      // Impostazione illeggibile: si segue il telefono.
      .catch(() => DEFAULT_THEME_PREFERENCE)
      .then((preference) => {
        if (!active) return;
        apply(preference);
        setState({ loaded: true, preference });
      });
    return () => {
      active = false;
    };
  }, [db]);

  const setPreference = useCallback(
    async (preference: ThemePreference) => {
      apply(preference);
      setState({ loaded: true, preference });
      await setSetting(db, SETTING_KEYS.themePreference, preference);
    },
    [db],
  );

  return (
    <ThemePreferenceContext.Provider value={{ ...state, setPreference }}>{children}</ThemePreferenceContext.Provider>
  );
}

export function useThemePreference(): ThemePreferenceApi {
  const value = useContext(ThemePreferenceContext);
  if (!value) throw new Error('useThemePreference fuori da ThemePreferenceProvider');
  return value;
}
