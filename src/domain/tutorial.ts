/**
 * Tutorial (v1.6, SPEC.md P85): un giro nell'app in 9 passi. Le schermate vere, con dati di esempio,
 * si scuriscono e resta illuminata una cosa alla volta, con un fumetto. Prima (v1.2, P60) erano
 * 5 pagine con un'icona e un testo. Scelte dell'utente del 22/12/2026:
 * - si apre da solo una volta, dopo il primo avvio e a chi aggiorna (dopo le Novità), e prima chiede;
 * - si rivede da Impostazioni → Informazioni, "Rivedi il tutorial".
 */

export type TourTab = 'home' | 'interventi' | 'scadenze' | 'rifornimenti' | 'costi';

/** Le cose che si possono illuminare (components/tour-target.tsx). */
export type TourTargetName = 'auto' | 'scheda' | 'km' | 'aggiungi' | 'prossima' | 'totale' | 'impostazioni';

export interface TourStep {
  tab: TourTab;
  target: TourTargetName;
  text: string;
}

export const TOUR_STEPS: readonly TourStep[] = [
  { tab: 'home', target: 'auto', text: 'Tocca qui per cambiare auto o aggiungerne una.' },
  { tab: 'home', target: 'scheda', text: 'Con la «i» apri la scheda tecnica: gomme, olio, batteria e lampadine, da dire al gommista o al ricambista.' },
  { tab: 'home', target: 'km', text: 'Aggiorna i km ogni tanto: così gli avvisi arrivano al momento giusto.' },
  { tab: 'interventi', target: 'aggiungi', text: 'Hai fatto un lavoro? Aggiungilo qui, con costo e foto della ricevuta.' },
  {
    tab: 'scadenze',
    target: 'prossima',
    text: "In cima c'è la scadenza più urgente. Quando l'hai fatta, segnala come fatta: PitStop calcola quando tocca di nuovo.",
  },
  { tab: 'scadenze', target: 'aggiungi', text: 'Da qui aggiungi bollo, assicurazione, gomme e altro.' },
  { tab: 'rifornimenti', target: 'aggiungi', text: "Segna ogni pieno: vedi quanto consuma l'auto." },
  { tab: 'costi', target: 'totale', text: "Quanto hai speso quest'anno, e per cosa." },
  {
    tab: 'home',
    target: 'impostazioni',
    text: "I dati restano sul telefono, a meno che sia tu a mandarli fuori. Qui puoi attivare il backup su Drive. C'è anche un widget per la schermata del telefono.",
  },
];

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * La parte visibile di quello che si illumina, dentro `area` (l'intestazione o la scheda). null se se
 * ne vede meno di metà, per esempio con caratteri molto grandi: allora il fumetto sta da solo.
 */
export function visibleSpot(target: Rect, area: Rect): Rect | null {
  const x = Math.max(target.x, area.x);
  const y = Math.max(target.y, area.y);
  const width = Math.min(target.x + target.width, area.x + area.width) - x;
  const height = Math.min(target.y + target.height, area.y + area.height) - y;
  if (width <= 0 || height <= 0 || width * height < (target.width * target.height) / 2) return null;
  return { x, y, width, height };
}

/**
 * Dove sta il fumetto: sotto la cosa illuminata se sta in alto, sopra se sta in basso. Se lì non c'è
 * posto (caratteri molto grandi) in fondo allo schermo, così i suoi pulsanti si toccano sempre.
 * Con i caratteri più grandi crescono sia le righe sia il loro numero: l'altezza va con il quadrato.
 */
export function bubbleSide(rect: Rect, screenHeight: number, fontScale: number): 'sotto' | 'sopra' | 'fondo' {
  const below = rect.y + rect.height / 2 < screenHeight / 2;
  const room = below ? screenHeight - rect.y - rect.height : rect.y;
  if (room < 170 * Math.max(1, fontScale) ** 2) return 'fondo';
  return below ? 'sotto' : 'sopra';
}

/**
 * Cosa aprire all'avvio, nell'ordine in cui si mettono una sopra l'altra: il tutorial va sotto le
 * Novità, così si vede dopo averle chiuse.
 */
export function startupPages(input: { showWhatsNew: boolean; tourSeen: boolean }): ('tutorial' | 'novita')[] {
  const pages: ('tutorial' | 'novita')[] = [];
  if (!input.tourSeen) pages.push('tutorial');
  if (input.showWhatsNew) pages.push('novita');
  return pages;
}
