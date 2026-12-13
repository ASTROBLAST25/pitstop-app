/**
 * Tutorial (v1.2, SPEC.md P60): 5 pagine da scorrere, una per scheda, con icona colorata, titolo e
 * due righe, come la pagina "Novità". Scelte dell'utente del 13/12/2026:
 * - si apre da solo dopo il primo avvio e una volta a chi aggiorna (dopo le Novità);
 * - "Salta" in alto, "Avanti" in basso, all'ultima pagina "Inizia";
 * - si rivede da Impostazioni → Informazioni, "Rivedi il tutorial".
 */
import type { IconName } from '@/components/ui';
import type { AccentName } from '@/theme/colors';

export interface TutorialPage {
  key: string;
  icon: IconName;
  accent: AccentName;
  title: string;
  text: string;
}

export const TUTORIAL_PAGES: readonly TutorialPage[] = [
  {
    key: 'home',
    icon: 'home',
    accent: 'blue',
    title: 'Home',
    text: "La tua auto a colpo d'occhio: i km, le prossime scadenze e i pulsanti per aggiungere un intervento o un rifornimento. Tocca il nome dell'auto in alto per passare a un'altra.",
  },
  {
    key: 'interventi',
    icon: 'build',
    accent: 'brown',
    title: 'Interventi',
    text: "Tutto quello che hai fatto all'auto, anno per anno, con costo, officina e foto della ricevuta. Con «Cerca…» e i filtri trovi subito un lavoro vecchio.",
  },
  {
    key: 'scadenze',
    icon: 'event',
    accent: 'teal',
    title: 'Scadenze',
    text: 'In alto la «Prossima» cosa da fare, sotto «Dopo» tutte le altre per data: tagliando, gomme, bollo, assicurazione e revisione. Quando ne fai una, PitStop calcola da solo la volta dopo.',
  },
  {
    key: 'rifornimenti',
    icon: 'local_gas_station',
    accent: 'olive',
    title: 'Rifornimenti',
    text: 'Segna litri e importo a ogni pieno: vedi quanto consuma l\'auto, quanto spendi e, in «Prezzo al litro», quali distributori ti costano meno.',
  },
  {
    key: 'costi',
    icon: 'bar_chart',
    accent: 'indigo',
    title: 'Costi',
    text: 'Quanto hai speso in un anno e per cosa. Tocca un gruppo per vedere le sue spese, o una colonna degli ultimi 5 anni per passare a quell\'anno.',
  },
];

/**
 * Cosa aprire all'avvio, nell'ordine in cui si mettono una sopra l'altra: il tutorial va sotto le
 * Novità, così si vede dopo averle chiuse.
 */
export function startupPages(input: { showWhatsNew: boolean; tutorialSeen: boolean }): ('tutorial' | 'novita')[] {
  const pages: ('tutorial' | 'novita')[] = [];
  if (!input.tutorialSeen) pages.push('tutorial');
  if (input.showWhatsNew) pages.push('novita');
  return pages;
}
