/** Quando nascondere il pulsante «+» mentre si scorre un elenco (components/add-button.tsx). */

/** Spostamenti più piccoli non contano: il dito che trema non deve far lampeggiare il pulsante. */
const MIN_MOVE = 12;

/**
 * true = nascosto, false = visibile, null = spostamento troppo piccolo (non cambia niente e il punto
 * di partenza resta quello di prima). In cima e in fondo all'elenco il pulsante si vede sempre.
 */
export function nextAddButtonHidden({
  previous,
  offset,
  end,
}: {
  previous: number;
  offset: number;
  /** Lo scorrimento massimo: altezza del contenuto meno quella visibile. */
  end: number;
}): boolean | null {
  if (offset <= MIN_MOVE || offset >= end - MIN_MOVE) return false;
  const moved = offset - previous;
  if (Math.abs(moved) < MIN_MOVE) return null;
  return moved > 0;
}
