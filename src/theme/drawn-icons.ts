/**
 * Icone disegnate dall'app, per quello che i Material Symbols non hanno: il motore del gruppo «Motore»
 * (26/12/2026), la batteria dell'auto (27/12/2026) e le parti dell'auto scelte dall'utente il 28/12/2026
 * (olio, freni, candele, cinghia…) e il 29/12/2026 (specchietto, portiera, finestrino, fari, sedile, cintura). Le usano sia l'app (components/ui.tsx) sia il widget.
 * Motore: sagoma da "engine" di Pictogrammers Material Design Icons (Apache 2.0), modificata a contorno.
 * Cintura: "seatbelt" della stessa raccolta (Apache 2.0), così com'è.
 */

/** Nei disegni il colore è scritto COLOR: lo mette drawnSvg. */
const FILLED = 'fill="COLOR" stroke="none"';

/** Una sagoma piena, con i buchi. */
const shape = (d: string) => `<path fill="COLOR" fill-rule="evenodd" d="${d}"/>`;

/** Un disegno a linee, dello stesso spessore dei Material Symbols; le parti piene hanno FILLED. */
const stroked = (content: string) =>
  `<g fill="none" stroke="COLOR" stroke-width="2" stroke-linejoin="round" stroke-linecap="round">${content}</g>`;

const DRAWINGS = {
  engine: shape(
    'M7 4v2h3v2H7l-2 2v3H3v-3H1v8h2v-3h2v3h3l2 2h8v-4h2v3h3V9h-3v3h-2V8h-6V6h3V4zM8 10h8v8h-5l-2-2H7v-5z',
  ),
  car_battery: shape(
    'M5 4h4v3H5zM15 4h4v3h-4zM2 7h20v13H2zM4 9h16v9H4zM6 12.5h4v2H6zM15 11h2v1.5h1.5v2H17V16h-2v-1.5h-1.5v-2H15z',
  ),
  // Olio.
  oil_can: stroked(
    `<path d="M5.5 11.5H14l5.6-3.6 1.4 1.6L15.5 18h-10z"/><path d="M5.5 13H2.2V9.8l3.3 1.7M9.5 11.5V8.2M7 8h5"/><path ${FILLED} d="M21 13.6c1.2 1.5 1.5 2.025 1.5 2.625a1.5 1.5 0 0 1 -3 0c0 -.6 .3 -1.125 1.5 -2.625z"/>`,
  ),
  // Dischi e gruppo «Freni».
  brake_disc: stroked(
    `<circle cx="11" cy="12" r="8.8"/><circle cx="11" cy="12" r="3"/><g ${FILLED}><circle cx="11" cy="6.2" r="1"/><circle cx="6" cy="9.1" r="1"/><circle cx="6" cy="14.9" r="1"/><circle cx="11" cy="17.8" r="1"/></g><path stroke-width="4.2" d="M18.6 7.6a8.8 8.8 0 0 1 0 8.8"/>`,
  ),
  // Pastiglie.
  brake_pad: stroked(
    `<path d="M1.8 9.5h2.7C9 5 15 5 19.5 9.5h2.7v4h-2.2L18.5 18.5C14.5 15.5 9.5 15.5 5.5 18.5L4 13.5H1.8z"/><path ${FILLED} d="M6.7 11C10 8.3 14 8.3 17.3 11l-.9 3.7c-2.8-1.3-6-1.3-8.8 0z"/>`,
  ),
  // Controllo freni.
  brake_check: stroked(
    `<path d="M4.3 5.2a10 10 0 0 0 0 13.6M19.7 5.2a10 10 0 0 1 0 13.6"/><circle cx="12" cy="12" r="6"/><path d="M12 8.8v3.6"/><circle cx="12" cy="15" r="1.1" ${FILLED}/>`,
  ),
  // Liquido freni.
  brake_fluid: stroked(
    `<path d="M4.3 5.2a10 10 0 0 0 0 13.6M19.7 5.2a10 10 0 0 1 0 13.6"/><circle cx="12" cy="12" r="6"/><path ${FILLED} d="M12 8.4c1.68 2.1 2.1 2.835 2.1 3.675a2.1 2.1 0 0 1 -4.2 0c0 -.84 .42 -1.575 2.1 -3.675z"/>`,
  ),
  // Candele.
  spark_plug: stroked(
    `<path d="M10 1.5h4V5.5h-4zM8.5 5.5h7l1 4.5h-9zM5.5 10h13v4h-13zM8.5 14v4.5h7V14M12 18.5v1M15.5 18.5v4H11"/>`,
  ),
  // Candelette.
  glow_plug: stroked(
    `<path d="M1.5 17H5c4.5 0 5-10 2.6-10S5.5 17 9.5 17s5-10 2.6-10S10 17 14 17s5-10 2.6-10S14.5 17 18.5 17h4"/>`,
  ),
  // Cinghia di distribuzione.
  timing_belt: stroked(
    `<path d="M4.4 11.6 14.6 3.7a4 4 0 0 1 6.1 4.8L13.1 18.8A5.4 5.4 0 1 1 4.4 11.6z"/><circle cx="8.3" cy="15.4" r="1.9"/><circle cx="17.3" cy="6.7" r="1" fill="COLOR"/>`,
  ),
  // FAP.
  particulate_filter: stroked(
    `<path d="M5 6.5h14v11H5zM1.5 12H5M19 12h3.5"/><g ${FILLED}><circle cx="9" cy="10" r="1.1"/><circle cx="12" cy="14" r="1.1"/><circle cx="15" cy="10" r="1.1"/><circle cx="8.5" cy="14.3" r=".8"/><circle cx="15.5" cy="14.3" r=".8"/><circle cx="12" cy="9.7" r=".8"/></g>`,
  ),
  // Ammortizzatori.
  shock_absorber: stroked(
    `<path d="M12 1.5V4M7 4h10M7 20h10M12 20v2.5M7.5 7.5l9-2M7.5 11.5l9-4M7.5 15.5l9-4M7.5 18.5l9-3"/>`,
  ),
  // Volante.
  steering_wheel: stroked(
    `<circle cx="12" cy="12" r="9.5"/><circle cx="12" cy="12" r="2.3"/><path d="M2.8 10.5 9.7 12M21.2 10.5 14.3 12M12 14.3v7"/>`,
  ),
  // Tergicristalli.
  windshield_wiper: stroked(
    `<path d="M2 10.5C8 4.5 16 4.5 22 10.5L18.5 19h-13z"/><path d="M12 19 8.5 10M6.3 11.2l4.6-1.9"/>`,
  ),
  // Specchietto (29/12/2026): il guscio, i riflessi del vetro e l'attacco alla portiera.
  side_mirror: stroked(
    `<path d="M9 4.5h9q3.2 0 3.2 3.2v4.6q0 3.2-3.2 3.2h-5.5Q6 15.5 6 9.5v-2q0-3 3-3z"/><path d="M11.5 11l3-3M15 12l3-3"/><path d="M6.6 12 2.5 14.5v5h4.8l2.7-4.6"/>`,
  ),
  // Portiera (29/12/2026): quella posteriore, con l'incavo della ruota.
  car_door: stroked(
    `<path d="M2.5 11.5 8 4.4Q8.8 3.5 10 3.5H19Q20 7 21.5 11.5V16.5Q18 17 17.5 20.5H6Q2.5 20.5 2.5 17z"/><path d="M2.5 11.5H21.5M12.5 15H15.5"/>`,
  ),
  // Finestrino, con i riflessi e il bordo della portiera.
  car_window: stroked(
    `<path d="M2.5 16.5 9.3 6.6Q10 5.5 11.4 5.5H21.5V16.5z"/><path d="M2 20.5H22M11.5 13l4-4M15.5 13.5l2.5-2.5"/>`,
  ),
  // Fari: il simbolo degli anabbaglianti.
  headlight: stroked(
    `<path d="M13.5 4.5H15q7 .8 7 7.2t-7 7.2h-1.5Q10.5 11.7 13.5 4.5z"/><path d="M8.8 6.2 2 8M8 10.8 2 12.5M8.2 15.2 2 17"/>`,
  ),
  // Sedile, con il poggiatesta.
  car_seat: stroked(
    `<path d="M6 2.5h3.5l.8 3.5H6.8z"/><path d="M5 8.5h5.5l1.8 6.5H18q2.5 0 2.5 2.3T18 19.5H9.3Q7.5 19.5 7.1 17.7z"/><path d="M9 22.5h9"/>`,
  ),
  // Cintura di sicurezza: la spia del cruscotto (persona di fronte, cintura sulla spalla e in vita).
  seat_belt: shape(
    'M12,2C13.11,2 14,2.9 14,4C14,5.11 13.11,6 12,6A2,2 0 0,1 10,4A2,2 0 0,1 12,2M12.39,14.79C14.03,14.79 15.46,14.89 16.64,15.04C16.7,12.32 16.46,9.92 16,9C15.87,8.73 15.69,8.5 15.5,8.3L7.43,15.22C8.79,15 10.5,14.79 12.39,14.79M7.46,17C7.59,18.74 7.85,20.5 8.27,22H10.34C10.05,21.12 9.84,20.09 9.68,19C9.68,19 12,18.56 14.32,19C14.16,20.09 13.95,21.12 13.66,22H15.73C16.17,20.45 16.43,18.61 16.56,16.79C15.41,16.65 14,16.54 12.39,16.54C10.46,16.54 8.78,16.75 7.46,17M12,7C12,7 9,7 8,9C7.66,9.68 7.44,11.15 7.37,12.96L13.92,7.34C12.93,7 12,7 12,7M18.57,5.67L17.43,4.34L13.92,7.35C14.47,7.54 15.05,7.84 15.5,8.3L18.57,5.67M20.67,15.83C20.58,15.8 19.14,15.33 16.64,15.04C16.63,15.61 16.6,16.2 16.56,16.79C18.81,17.07 20.1,17.5 20.12,17.5L20.67,15.83M7.37,12.96L3.43,16.34L4.32,17.82C4.34,17.81 5.5,17.36 7.46,17C7.35,15.59 7.32,14.2 7.37,12.96Z',
  ),
  // Marmitta.
  muffler: stroked(
    `<path d="M2 8h3.5M5.5 5.5h9q2 0 2 2v3q0 2-2 2h-9zM16.5 9H18q3 0 3 3v1.5"/><path d="M19 17.5q1.5 1 0 2.5M22 17.5q1.5 1 0 2.5"/>`,
  ),
};

export type DrawnIconName = keyof typeof DRAWINGS;

export const DRAWN_ICON_NAMES = Object.keys(DRAWINGS) as DrawnIconName[];

export function isDrawnIcon(name: string): name is DrawnIconName {
  return Object.hasOwn(DRAWINGS, name);
}

/** Il disegno nel colore dato, per il widget. */
export function drawnSvg(name: DrawnIconName, color: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">${DRAWINGS[name].replaceAll('COLOR', color)}</svg>`;
}

/**
 * Gli stessi disegni in nero come indirizzo «data:», per expo-image (che poi li colora con tintColor).
 * Su Android servono in base64.
 */
export const DRAWN_ICON_URIS = Object.fromEntries(
  DRAWN_ICON_NAMES.map((name) => [name, `data:image/svg+xml;base64,${btoa(drawnSvg(name, '#000000'))}`]),
) as Record<DrawnIconName, string>;
