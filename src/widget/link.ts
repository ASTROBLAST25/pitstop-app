/**
 * Link del widget "Prossime scadenze" (v1.1, SPEC.md §9.7): toccando una riga si apre la scheda
 * Scadenze e, sopra, il dettaglio di quella scadenza o di quel piano; così "Indietro" riporta
 * all'elenco delle scadenze (scelta dell'utente). Il link è "scadenze?apri=piano-<id>".
 */
export type WidgetTargetKind = 'piano' | 'scadenza';

export interface WidgetTarget {
  kind: WidgetTargetKind;
  id: string;
}

/** Percorso da aggiungere a "<schema>://" per aprire il dettaglio dalla scheda Scadenze. */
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
  if ((kind !== 'piano' && kind !== 'scadenza') || id.length === 0) return null;
  return { kind, id };
}
