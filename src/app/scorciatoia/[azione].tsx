/**
 * Arrivo da una scorciatoia dell'icona (v1.4, SPEC.md P66): gira alla pagina giusta
 * dell'auto selezionata. Se l'app era chiusa mette prima la Home, così «Indietro» (e il ritorno
 * dopo «Salva») porta alla Home invece di chiudere l'app. Il blocco con impronta resta davanti.
 */
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useEffect } from 'react';
import { View } from 'react-native';

import { usePalette } from '@/theme/use-palette';

const TARGETS: Record<string, Href> = {
  rifornimento: '/rifornimento/nuovo',
  intervento: '/intervento/nuovo',
  km: '/km',
  scadenze: '/scadenze',
};

export default function ShortcutScreen() {
  const { azione } = useLocalSearchParams<{ azione: string }>();
  const palette = usePalette();

  useEffect(() => {
    const target = TARGETS[azione ?? ''] ?? '/';
    // Scadenze è una scheda: basta andarci. Le altre sono pagine sopra la Home.
    if (target === '/' || target === '/scadenze' || router.canGoBack()) {
      router.replace(target);
      return;
    }
    router.replace('/');
    router.push(target);
  }, [azione]);

  return <View style={{ flex: 1, backgroundColor: palette.background }} />;
}
