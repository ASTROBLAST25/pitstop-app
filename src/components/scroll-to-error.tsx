/**
 * Dopo «Controlla i dati» la schermata scorre da sola al primo campo in rosso (v1.6, test completo
 * del 21/12/2026: nei moduli lunghi il campo sbagliato poteva restare fuori schermo).
 *
 * - `Screen` (ui.tsx) crea lo scorritore con `useErrorScroller` e lo passa ai campi.
 * - Ogni campo (TextField, ChoiceField, DateField…) chiama `useScrollToError`: finché ha un errore
 *   resta segnato. Si scorre quando un campo diventa rosso e a ogni avviso «Controlla i dati»
 *   (confirm.ts), anche se l'errore è lo stesso di prima.
 * - Si va al campo segnato più in alto, solo se non si vede già. Gli errori di uno stesso
 *   salvataggio arrivano insieme: si aspetta il disegno e si misura una volta sola.
 * - Fuori da una `Screen` che scorre (finestre, schermate fisse) non succede niente.
 *
 * Con lo stesso scorritore `useRevealWhile` tiene in vista una casella con i suoi suggerimenti,
 * anche quando la tastiera stringe la pagina.
 */
import { createContext, useContext, useEffect, useMemo, useRef, type ComponentRef, type RefObject } from 'react';
import type { LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent, ScrollView, View } from 'react-native';

import { onCheckData } from './confirm';

/** Spazio lasciato sopra il campo, perché si veda anche la sua etichetta. */
const MARGIN = 24;

type ViewNode = ComponentRef<typeof View>;
type ScrollNode = ComponentRef<typeof ScrollView>;
type FieldRef = RefObject<ViewNode | null>;

interface ErrorScroller {
  /** Il campo ha un errore: resta segnato fino a `remove`. */
  add: (field: FieldRef) => void;
  remove: (field: FieldRef) => void;
  /** Scorre al campo segnato più in alto (al prossimo disegno). */
  scroll: () => void;
  /** Il blocco da tenere in vista, anche quando cambia l'altezza della pagina; `null` per smettere. */
  reveal: (block: FieldRef | null) => void;
}

const ErrorScrollContext = createContext<ErrorScroller | null>(null);

export const ErrorScrollProvider = ErrorScrollContext.Provider;

function measureY(field: FieldRef, content: ViewNode): Promise<number | null> {
  return new Promise((resolve) => {
    const node = field.current;
    if (!node) {
      resolve(null);
      return;
    }
    node.measureLayout(
      content,
      (_x: number, y: number) => resolve(y),
      () => resolve(null),
    );
  });
}

/** Per `Screen`: i riferimenti da dare a ScrollView e al suo contenuto, e lo scorritore per i campi. */
export function useErrorScroller() {
  const scrollRef = useRef<ScrollNode>(null);
  const contentRef = useRef<ViewNode>(null);
  const viewport = useRef({ offset: 0, height: 0 });
  const fields = useRef(new Set<FieldRef>());
  const scheduled = useRef(false);
  const revealed = useRef<FieldRef | null>(null);

  const scroller = useMemo<ErrorScroller>(
    () => ({
      add: (field) => {
        fields.current.add(field);
      },
      remove: (field) => {
        fields.current.delete(field);
      },
      reveal: (block) => {
        revealed.current = block;
        if (!block) return;
        requestAnimationFrame(() => {
          const content = contentRef.current;
          if (!content) return;
          revealed.current?.current?.measureLayout(
            content,
            (_x: number, y: number, _width: number, blockHeight: number) => {
              const { offset, height } = viewport.current;
              const bottom = y + blockHeight;
              if (bottom <= offset + height) return;
              // Quanto basta per vederne il fondo, senza far uscire in alto l'etichetta.
              const target = Math.min(bottom + MARGIN - height, y - MARGIN);
              scrollRef.current?.scrollTo({ y: Math.max(0, target), animated: true });
            },
            () => {},
          );
        });
      },
      scroll: () => {
        if (scheduled.current) return;
        scheduled.current = true;
        requestAnimationFrame(() => {
          scheduled.current = false;
          const content = contentRef.current;
          if (!content || fields.current.size === 0) return;
          void Promise.all([...fields.current].map((f) => measureY(f, content))).then((ys) => {
            const found = ys.filter((y): y is number => y !== null);
            if (found.length === 0) return;
            const top = Math.min(...found);
            const { offset, height } = viewport.current;
            const visible = top >= offset && top <= offset + height - 3 * MARGIN;
            if (!visible) scrollRef.current?.scrollTo({ y: Math.max(0, top - MARGIN), animated: true });
          });
        });
      },
    }),
    [],
  );

  // «Controlla i dati»: le schermate rimaste sotto nella pila non hanno campi segnati e non scorrono.
  useEffect(() => onCheckData(scroller.scroll), [scroller]);

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    viewport.current.offset = e.nativeEvent.contentOffset.y;
  };
  const onLayout = (e: LayoutChangeEvent) => {
    viewport.current.height = e.nativeEvent.layout.height;
    // La tastiera si è aperta o chiusa: il blocco da mostrare va ricontrollato.
    scroller.reveal(revealed.current);
  };
  return { scroller, scrollRef, contentRef, onScroll, onLayout };
}

/** Finché `active`, tiene in vista il contenitore su cui si mette il riferimento. */
export function useRevealWhile(active: boolean): FieldRef {
  const ref = useRef<ViewNode>(null);
  const scroller = useContext(ErrorScrollContext);
  useEffect(() => {
    if (!active || !scroller) return;
    scroller.reveal(ref);
    return () => scroller.reveal(null);
  }, [active, scroller]);
  return ref;
}

/** Per i campi: il riferimento da mettere sul loro contenitore. */
export function useScrollToError(error: string | null | undefined): FieldRef {
  const ref = useRef<ViewNode>(null);
  const scroller = useContext(ErrorScrollContext);
  const hasError = Boolean(error);
  useEffect(() => {
    if (!hasError || !scroller) return;
    scroller.add(ref);
    scroller.scroll();
    return () => scroller.remove(ref);
  }, [hasError, scroller]);
  return ref;
}
