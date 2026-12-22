/**
 * "Uscire senza salvare?" (v1.1, scelta dell'utente del 09/12/2026).
 *
 * Un modulo in cui l'utente ha scritto o scelto qualcosa chiede conferma prima di chiudersi con
 * Indietro (tasto del telefono o freccia in alto): "Resta" o "Esci". Se non ha toccato niente,
 * esce subito.
 *
 * Dopo un salvataggio (o un'eliminazione) la pagina si chiude da sola: chi la chiude chiama prima
 * `allowExit()`, così la domanda non compare.
 */
import { usePreventRemove } from 'expo-router';
import { useState } from 'react';

import { confirm } from './confirm';

/** Fino a quando l'uscita è permessa senza domanda (millisecondi). */
let allowedUntil = 0;

/** Da chiamare subito prima di chiudere la pagina dopo un salvataggio riuscito. */
export function allowExit(): void {
  allowedUntil = Date.now() + 3000;
}

/**
 * Con `dirty` vero, Indietro chiede "Uscire senza salvare?". Le parole si possono cambiare
 * (es. "Uscire senza inviare?" nella pagina dei suggerimenti, P61).
 */
export function useUnsavedGuard(
  dirty: boolean,
  words: { title: string; message: string } = { title: 'Uscire senza salvare?', message: 'Quello che hai scritto si perde.' },
): void {
  // Dopo `repeat` il blocco è già tolto dalla libreria: lo stato `released` lo allinea a `dirty`,
  // altrimenti la libreria avvisa che `preventRemove` è ancora vero. Si azzera se `dirty` cambia.
  const [released, setReleased] = useState(false);
  const [lastDirty, setLastDirty] = useState(dirty);
  if (lastDirty !== dirty) {
    setLastDirty(dirty);
    setReleased(false);
  }

  // `repeat` toglie il blocco e ripete l'uscita: ripetere l'azione a mano la bloccherebbe di nuovo.
  usePreventRemove(dirty && !released, ({ repeat }) => {
    if (Date.now() < allowedUntil) {
      setReleased(true);
      repeat();
      return;
    }
    void confirm(words.title, words.message, {
      confirmLabel: 'Esci',
      cancelLabel: 'Resta',
      tone: 'warning',
      preferCancel: true,
    }).then((leave) => {
      if (!leave) return;
      setReleased(true);
      repeat();
    });
  });
}
