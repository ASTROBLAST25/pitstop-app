/**
 * «Scegli l'icona» (v1.1, P52): la pagina delle icone, aperta dal modulo del lavoro toccando l'icona
 * accanto al nome, avvisa il modulo rimasto aperto sotto, che mostra subito l'icona scelta.
 * Come per "+ Nuovo" gruppo (category-events.ts), ogni modulo ha un suo numero di richiesta.
 */
type Listener = (icon: string) => void;

const listeners = new Map<string, Listener>();
let counter = 0;

/** Un numero di richiesta nuovo, uno per modulo. */
export function newIconRequest(): string {
  counter += 1;
  return `i${counter}`;
}

/** Restituisce la funzione per smettere di ascoltare. */
export function onIconChosen(request: string, listener: Listener): () => void {
  listeners.set(request, listener);
  return () => {
    if (listeners.get(request) === listener) listeners.delete(request);
  };
}

export function announceIconChosen(request: string, icon: string): void {
  listeners.get(request)?.(icon);
}
