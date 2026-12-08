/**
 * Ciò che vale solo per questa apertura dell'app (si perde chiudendola).
 *
 * `setupThisSession`: in questa apertura si è passati dal benvenuto (primo avvio, oppure
 * ripristino di un backup dal benvenuto). Serve alla pagina delle novità (S21): dopo il
 * benvenuto non si mostra, si segna solo come vista la versione installata.
 */
let setupThisSession = false;

export function markSetupThisSession(): void {
  setupThisSession = true;
}

export function wasSetupThisSession(): boolean {
  return setupThisSession;
}
