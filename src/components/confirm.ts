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
  resolve: (confirmed: boolean) => void;
}

export interface ToastRequest {
  id: number;
  message: string;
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

export function dismissToast(id: number): void {
  if (state.toast?.id === id) setState({ ...state, toast: null });
}

function push(request: Omit<DialogRequest, 'id' | 'resolve'>): Promise<boolean> {
  return new Promise((resolve) => {
    setState({ ...state, dialogs: [...state.dialogs, { ...request, id: nextId++, resolve }] });
  });
}

export function confirm(
  title: string,
  message: string,
  options: { confirmLabel?: string; cancelLabel?: string; destructive?: boolean; tone?: 'warning'; icon?: IconName } = {},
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
    destructive,
  });
}

const NOTIFY_ICONS: Record<'error' | 'warning' | 'success', IconName> = {
  error: 'error',
  warning: 'warning',
  success: 'check_circle',
};

/** Messaggio con un solo pulsante "OK". Di base è un errore (icona rossa). */
export function notify(title: string, message: string, tone: 'error' | 'warning' | 'success' = 'error'): void {
  void push({ title, message, tone, icon: NOTIFY_ICONS[tone], confirmLabel: null, destructive: false });
}

/** Avviso piccolo in basso, con la spunta, che sparisce da solo dopo qualche secondo. */
export function toast(message: string): void {
  setState({ ...state, toast: { id: nextId++, message } });
}
