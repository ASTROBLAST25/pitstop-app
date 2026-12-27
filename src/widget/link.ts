/**
 * Link del widget "Prossime scadenze" (v1.1, SPEC.md §9.7): toccando una riga si apre il dettaglio
 * di quella scadenza, di quel piano o del tagliando, con la Home sotto: "Indietro" porta lì
 * (scelta dell'utente del 27/12/2026, prima tornava all'elenco delle scadenze). Il link è
 * "scadenze?apri=piano-<id>": passa dalla scheda Scadenze, che apre la pagina.
 */
export type WidgetTargetKind = 'piano' | 'scadenza' | 'tagliando';

export interface WidgetTarget {
  kind: WidgetTargetKind;
  id: string;
}

/** Percorso da aggiungere a "<schema>://" per aprire il dettaglio. */
export function widgetTargetPath(target: WidgetTarget): string {
  return `scadenze?apri=${target.kind}-${encodeURIComponent(target.id)}`;
}

/** Dal parametro "apri" della scheda Scadenze; null se manca o non è valido. */
export function parseWidgetTarget(value: string | string[] | undefined): WidgetTarget | null {
  if (typeof value !== 'string') return null;
  const dash = value.indexOf('-');
  if (dash < 0) return null;
  const kind = value.slice(0, dash);
  const id = value.slice(dash + 1);
  if ((kind !== 'piano' && kind !== 'scadenza' && kind !== 'tagliando') || id.length === 0) return null;
  return { kind, id };
}
