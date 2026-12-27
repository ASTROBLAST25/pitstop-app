/**
 * Icone disegnate dall'app, per quello che i Material Symbols non hanno: il motore del gruppo «Motore»
 * (26/12/2026) e la batteria dell'auto (27/12/2026). Le usano sia l'app (components/ui.tsx) sia il widget.
 * Motore: sagoma da "engine" di Pictogrammers Material Design Icons (Apache 2.0), modificata a contorno.
 */
const PATHS = {
  engine:
    'M7 4v2h3v2H7l-2 2v3H3v-3H1v8h2v-3h2v3h3l2 2h8v-4h2v3h3V9h-3v3h-2V8h-6V6h3V4zM8 10h8v8h-5l-2-2H7v-5z',
  car_battery:
    'M5 4h4v3H5zM15 4h4v3h-4zM2 7h20v13H2zM4 9h16v9H4zM6 12.5h4v2H6zM15 11h2v1.5h1.5v2H17V16h-2v-1.5h-1.5v-2H15z',
};

export type DrawnIconName = keyof typeof PATHS;

export function isDrawnIcon(name: string): name is DrawnIconName {
  return Object.hasOwn(PATHS, name);
}

/** Il disegno nel colore dato, per il widget. */
export function drawnSvg(name: DrawnIconName, color: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="${color}" fill-rule="evenodd" d="${PATHS[name]}"/></svg>`;
}

/**
 * Gli stessi disegni in nero come indirizzo «data:», per expo-image (che poi li colora con tintColor).
 * Su Android servono in base64.
 */
export const DRAWN_ICON_URIS: Record<DrawnIconName, string> = {
  engine:
    'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCI+PHBhdGggZmlsbD0iIzAwMDAwMCIgZmlsbC1ydWxlPSJldmVub2RkIiBkPSJNNyA0djJoM3YySDdsLTIgMnYzSDN2LTNIMXY4aDJ2LTNoMnYzaDNsMiAyaDh2LTRoMnYzaDNWOWgtM3YzaC0yVjhoLTZWNmgzVjR6TTggMTBoOHY4aC01bC0yLTJIN3YtNXoiLz48L3N2Zz4=',
  car_battery:
    'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCI+PHBhdGggZmlsbD0iIzAwMDAwMCIgZmlsbC1ydWxlPSJldmVub2RkIiBkPSJNNSA0aDR2M0g1ek0xNSA0aDR2M2gtNHpNMiA3aDIwdjEzSDJ6TTQgOWgxNnY5SDR6TTYgMTIuNWg0djJINnpNMTUgMTFoMnYxLjVoMS41djJIMTdWMTZoLTJ2LTEuNWgtMS41di0ySDE1eiIvPjwvc3ZnPg==',
};
