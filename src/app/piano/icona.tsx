/**
 * «Scegli l'icona» di un lavoro (v1.1, P52): si apre dal modulo del lavoro toccando l'icona accanto
 * al nome. Toccando un'icona si torna al modulo, che la mostra subito (si salva con «Salva»).
 * Parametri: `richiesta` (il modulo da avvisare), `icona` (quella di adesso), `partenza` (quella di
 * partenza del lavoro) e `colore` (il colore del gruppo).
 */
import { router, useLocalSearchParams } from 'expo-router';

import { IconPicker } from '@/components/icon-picker';
import { AppText, Screen, type IconName } from '@/components/ui';
import { announceIconChosen } from '@/state/icon-events';
import { isPlanIcon } from '@/theme/accents';
import { usePalette } from '@/theme/use-palette';

export default function ChooseIconScreen() {
  const palette = usePalette();
  const { richiesta, icona, partenza, colore } = useLocalSearchParams<{
    richiesta?: string;
    icona?: string;
    partenza?: string;
    colore?: string;
  }>();
  const start: IconName | null = partenza && isPlanIcon(partenza) ? partenza : null;
  const color = colore && colore.length <= 40 ? colore : palette.primary;

  if (!richiesta) {
    return (
      <Screen>
        <AppText>Apri questa pagina dal modulo del lavoro.</AppText>
      </Screen>
    );
  }

  return (
    <Screen>
      <AppText variant="caption">Tocca l&apos;icona che vuoi: torni al lavoro, e la salvi con «Salva». Il colore lo dà il gruppo.</AppText>
      <IconPicker
        value={icona ?? ''}
        color={color}
        start={start}
        onChange={(icon) => {
          announceIconChosen(richiesta, icon);
          router.back();
        }}
      />
    </Screen>
  );
}
