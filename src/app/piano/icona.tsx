/**
 * «Scegli l'icona» di un lavoro (v1.1, P52) o di un gruppo creato dall'utente (dal 13/12/2026, P54):
 * si apre dal modulo toccando l'icona accanto al nome. Toccando un'icona si torna al modulo, che la
 * mostra subito (si salva con il pulsante del modulo).
 * Parametri: `richiesta` (il modulo da avvisare), `icona` (quella di adesso), `partenza` (quella di
 * partenza), `colore` e `per` ("gruppo", "scadenza" o "intervento", dal 29/12/2026, P122; senza, un lavoro).
 */
import { router, useLocalSearchParams } from 'expo-router';

import { IconPicker } from '@/components/icon-picker';
import { AppText, Screen, type IconName } from '@/components/ui';
import { announceIconChosen } from '@/state/icon-events';
import { ADMIN_ICONS, isPlanIcon } from '@/theme/accents';
import { usePalette } from '@/theme/use-palette';

const TEXTS: Record<string, string> = {
  gruppo:
    "Tocca l'icona che vuoi: torni al gruppo, e la salvi con il pulsante in fondo. Si vede negli interventi e nei costi; ogni lavoro ha la sua icona.",
  scadenza: "Tocca l'icona che vuoi: torni alla scadenza, e la salvi con «Salva».",
  intervento: "Tocca l'icona che vuoi: torni all'intervento, e la salvi con «Salva». Il colore lo dà il gruppo.",
  lavoro: "Tocca l'icona che vuoi: torni al lavoro, e la salvi con «Salva». Il colore lo dà il gruppo.",
};

export default function ChooseIconScreen() {
  const palette = usePalette();
  const { richiesta, icona, partenza, colore, per } = useLocalSearchParams<{
    richiesta?: string;
    icona?: string;
    partenza?: string;
    colore?: string;
    per?: string;
  }>();
  // Il calendario è l'icona di partenza delle scadenze «Altro», ma non è tra quelle dei lavori.
  const start: IconName | null =
    partenza === ADMIN_ICONS.altro ? ADMIN_ICONS.altro : partenza && isPlanIcon(partenza) ? partenza : null;
  const color = colore && colore.length <= 40 ? colore : palette.primary;

  if (!richiesta) {
    return (
      <Screen>
        <AppText>Apri questa pagina da una scadenza, un intervento, un lavoro o un gruppo.</AppText>
      </Screen>
    );
  }

  return (
    <Screen>
      <AppText variant="caption">
        {TEXTS[per ?? 'lavoro'] ?? TEXTS.lavoro}
      </AppText>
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
