/**
 * "+ Nuova" nei moduli di intervento e piano (v1.1, SPEC.md §6.2 "Categorie", P38): la schermata
 * della categoria, aperta dal modulo, avvisa il modulo rimasto aperto sotto, che sceglie subito
 * la categoria appena creata. Si avvisa dopo il refresh, quando la categoria è già tra le scelte.
 *
 * Ogni modulo ha un suo numero di richiesta, passato alla schermata della categoria: possono
 * esserci due moduli aperti uno sopra l'altro (il piano, e sopra la modifica di un suo
 * intervento), e la categoria nuova deve andare solo a quello da cui è partita.
 */
type Listener = (key: string) => void;

const listeners = new Map<string, Listener>();
let counter = 0;

/** Un numero di richiesta nuovo, uno per modulo. */
export function newCategoryRequest(): string {
  counter += 1;
  return `m${counter}`;
}

/** Restituisce la funzione per smettere di ascoltare. */
export function onCategoryCreated(request: string, listener: Listener): () => void {
  listeners.set(request, listener);
  return () => {
    if (listeners.get(request) === listener) listeners.delete(request);
  };
}

export function announceCategoryCreated(request: string, key: string): void {
  listeners.get(request)?.(key);
}
