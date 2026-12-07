/**
 * Restituisce i colori del tema attivo (chiaro o scuro, come il telefono).
 */
import { useColorScheme } from 'react-native';

import { DARK, LIGHT, type Palette } from './colors';

export function usePalette(): Palette {
  return useColorScheme() === 'dark' ? DARK : LIGHT;
}
