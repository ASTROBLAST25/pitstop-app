/**
 * Finestre di PitStop (v1.1, SPEC.md §6.3): al posto delle finestre di sistema di Android, una
 * finestra arrotondata con lo stile dell'app, disegnata da <DialogHost /> (components/dialog-host.tsx),
 * e un avviso piccolo in basso per i messaggi "tutto a posto".
 *
 * - confirm(): Annulla / Conferma, restituisce true se l'utente conferma. Toccare fuori o
 *   "Indietro" vale come Annulla.
 * - notify(): messaggio con un solo "OK"; per tono un'icona: errore (rossa, la scelta di base),
 *   avviso (gialla, "Controlla i dati") o fatto (verde, messaggi con istruzioni da leggere).
 * - toast(): avviso piccolo in basso che sparisce da solo, per "fatto" senza nient'altro da dire.
 *
 * Le richieste vanno in coda: se ne arrivano due insieme si vedono una dopo l'altra.
 * Quando l'app si blocca (impronta), le domande aperte si chiudono come «Annulla»: cancelConfirmations().
 * Questo file non importa React Native: si usa anche fuori dai componenti.
 */
import type { IconName } from './ui';

export type DialogTone = 'danger' | 'warning' | 'error' | 'success' | 'question';

export interface DialogRequest {
  id: number;
  title: string;
  message: string;
  tone: DialogTone;
  icon: IconName;
  /** null = messaggio con il solo "OK". */
  confirmLabel: string | null;
  /** Pulsante di conferma rosso. */
  destructive: boolean;
  /** Il pulsante che annulla (di solito "Annulla"). */
  cancelLabel?: string;
  /** In evidenza il pulsante che annulla (es. «Resta»): l'altro farebbe perdere qualcosa. */
  preferCancel?: boolean;
  /** Secondi in cui il pulsante di conferma resta grigio, con il conto alla rovescia. */
  waitSeconds?: number;
  resolve: (confirmed: boolean) => void;
}

export interface ToastRequest {
  id: number;
  message: string;
  /** Avviso con «Annulla» (P110): viene chiamata una sola delle due. */
  undo?: UndoActions;
}

export interface UndoActions {
  onUndo: () => void;
  /** L'avviso se n'è andato senza «Annulla»: tempo scaduto o sostituito da un altro avviso. */
  onExpire?: () => void;
}

export interface DialogState {
  dialogs: readonly DialogRequest[];
  toast: ToastRequest | null;
}

let state: DialogState = { dialogs: [], toast: null };
let nextId = 1;
const listeners = new Set<() => void>();

function setState(next: DialogState) {
  state = next;
  for (const listener of listeners) listener();
}

/** Per <DialogHost /> (useSyncExternalStore). */
export function subscribeDialogs(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getDialogState(): DialogState {
  return state;
}

/** Chiude una finestra della coda con la risposta data (una seconda risposta non conta). */
export function answerDialog(id: number, confirmed: boolean): void {
  const current = state.dialogs.find((d) => d.id === id);
  if (!current) return;
  setState({ ...state, dialogs: state.dialogs.filter((d) => d.id !== id) });
  current.resolve(confirmed);
}

/**
 * Chiude come «Annulla» tutte le domande aperte o in coda (non i messaggi con il solo "OK").
 * Quando l'app si blocca: dopo lo sblocco nessuna conferma (per esempio «Elimina») resta pronta
 * da toccare senza impronta (test di sicurezza del 15/12/2026).
 */
export function cancelConfirmations(): void {
  const open = state.dialogs.filter((d) => d.confirmLabel !== null);
  if (open.length === 0) return;
  setState({ ...state, dialogs: state.dialogs.filter((d) => d.confirmLabel === null) });
  for (const dialog of open) dialog.resolve(false);
}

export function dismissToast(id: number): void {
  const current = state.toast;
  if (current?.id !== id) return;
  setState({ ...state, toast: null });
  current.undo?.onExpire?.();
}

/** «Annulla» toccato nell'avviso. */
export function undoFromToast(id: number): void {
  const current = state.toast;
  if (current?.id !== id) return;
  setState({ ...state, toast: null });
  current.undo?.onUndo();
}

function showToast(next: Omit<ToastRequest, 'id'>): void {
  const previous = state.toast;
  setState({ ...state, toast: { id: nextId++, ...next } });
  previous?.undo?.onExpire?.();
}

function push(request: Omit<DialogRequest, 'id' | 'resolve'>): Promise<boolean> {
  // Due tocchi ravvicinati sullo stesso pulsante: la domanda si fa una volta e il secondo tocco si
  // ignora, senza risposta (un «no» farebbe andare avanti chi chiede, per esempio chiudendo la pagina).
  if (state.dialogs.some((d) => d.title === request.title && d.message === request.message)) return new Promise(() => {});
  return new Promise((resolve) => {
    setState({ ...state, dialogs: [...state.dialogs, { ...request, id: nextId++, resolve }] });
  });
}

export function confirm(
  title: string,
  message: string,
  options: {
    confirmLabel?: string;
    cancelLabel?: string;
    destructive?: boolean;
    tone?: 'warning';
    icon?: IconName;
    preferCancel?: boolean;
    waitSeconds?: number;
  } = {},
): Promise<boolean> {
  const destructive = options.destructive ?? false;
  const tone: DialogTone = destructive ? 'danger' : (options.tone ?? 'question');
  const icon: IconName = options.icon ?? (destructive ? 'delete' : tone === 'warning' ? 'warning' : 'help');
  return push({
    title,
    message,
    tone,
    icon,
    confirmLabel: options.confirmLabel ?? 'Conferma',
    cancelLabel: options.cancelLabel,
    preferCancel: options.preferCancel,
    waitSeconds: options.waitSeconds,
    destructive,
  });
}

const NOTIFY_ICONS: Record<'error' | 'warning' | 'success', IconName> = {
  error: 'error',
  warning: 'warning',
  success: 'check_circle',
};

/** Chi vuole sapere quando un modulo mostra «Controlla i dati» (le schermate: scroll-to-error.tsx). */
const checkDataListeners = new Set<() => void>();

/** Si iscrive all'avviso «Controlla i dati»; restituisce la funzione per togliere l'iscrizione. */
export function onCheckData(listener: () => void): () => void {
  checkDataListeners.add(listener);
  return () => {
    checkDataListeners.delete(listener);
  };
}

/** Messaggio con un solo pulsante "OK". Di base è un errore (icona rossa). */
export function notify(title: string, message: string, tone: 'error' | 'warning' | 'success' = 'error'): void {
  // Ogni salvataggio con campi sbagliati riporta la schermata al primo campo in rosso, anche se è
  // lo stesso errore di prima (il campo non «diventa» rosso di nuovo).
  if (title === 'Controlla i dati') checkDataListeners.forEach((listener) => listener());
  void push({ title, message, tone, icon: NOTIFY_ICONS[tone], confirmLabel: null, destructive: false });
}

/** «Controlla i dati»: con un errore solo la finestra dice quale (P104). */
export function notifyCheckData(...errors: (string | null | undefined)[]): void {
  const found = errors.filter((e): e is string => !!e);
  notify('Controlla i dati', found.length === 1 ? found[0] : 'Alcuni campi non sono validi: sono segnati in rosso.', 'warning');
}

/** Avviso piccolo in basso, con la spunta, che sparisce da solo dopo qualche secondo. */
export function toast(message: string): void {
  showToast({ message });
}

/** Avviso in basso con «Annulla», dopo un'eliminazione. */
export function undoToast(message: string, undo: UndoActions): void {
  showToast({ message, undo });
}
