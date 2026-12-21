/**
 * «Segna come pagata/fatta» aperta dalla pagina di una scadenza (21/12/2026): al ritorno quella
 * pagina mostra la scadenza nuova al posto di quella appena chiusa (scelta del 09/12/2026).
 * Prima si tornava indietro e subito dopo si sostituiva la pagina: il secondo passo si perdeva e
 * restava aperta la scadenza già pagata. Come icon-events.ts, un passaggio tra due pagine.
 */
let pending: { from: string; to: string } | null = null;

/** Da chiamare prima di tornare alla pagina della scadenza `from`. */
export function openNextOnReturn(from: string, to: string): void {
  pending = { from, to };
}

/** La scadenza nuova da mostrare nella pagina di `from`, una volta sola; null se non c'è. */
export function takeNextToOpen(from: string): string | null {
  if (pending?.from !== from) return null;
  const { to } = pending;
  pending = null;
  return to;
}
