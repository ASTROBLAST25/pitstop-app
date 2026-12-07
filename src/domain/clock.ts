/**
 * Orologio dell'app: l'unico punto da cui si legge "oggi" (SPEC.md §5.2).
 *
 * Le date senza orario (scadenze, interventi, immatricolazione…) sono testi 'AAAA-MM-GG'
 * costruiti dall'ora LOCALE del telefono. Non si usa mai toISOString(), che lavora in UTC:
 * in Italia, tra mezzanotte e l'1 (o le 2 d'estate), darebbe la data di ieri.
 *
 * Negli strumenti sviluppatore e nei test si può simulare la data di oggi.
 */
import { format, parseISO } from 'date-fns';

/** Data di calendario senza orario, nel formato 'AAAA-MM-GG'. */
export type IsoDate = string;

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

let simulatedToday: IsoDate | null = null;
let nowProvider: () => Date = () => new Date();

/** Istante attuale (rispetta l'orologio finto dei test). */
export function now(): Date {
  return nowProvider();
}

/** Data di oggi, o quella simulata se impostata. */
export function today(): IsoDate {
  return simulatedToday ?? toIsoDate(now());
}

/** Istante attuale in formato ISO 8601 UTC, per i campi created_at / updated_at. */
export function nowTimestamp(): string {
  return now().toISOString();
}

/** Converte un Date nella sua data di calendario LOCALE. */
export function toIsoDate(date: Date): IsoDate {
  return format(date, 'yyyy-MM-dd');
}

/** Converte 'AAAA-MM-GG' in un Date alla mezzanotte locale. */
export function fromIsoDate(value: IsoDate): Date {
  return parseISO(value);
}

/** true se il testo è una data reale nel formato 'AAAA-MM-GG' (es. rifiuta 2026-02-30). */
export function isValidIsoDate(value: string): boolean {
  if (!ISO_DATE_PATTERN.test(value)) return false;
  const date = fromIsoDate(value);
  return !Number.isNaN(date.getTime()) && toIsoDate(date) === value;
}

/** Imposta (o toglie, con null) la data simulata. Solo strumenti sviluppatore e test. */
export function setSimulatedToday(value: IsoDate | null): void {
  if (value !== null && !isValidIsoDate(value)) {
    throw new Error(`Data simulata non valida: ${value}`);
  }
  simulatedToday = value;
}

export function getSimulatedToday(): IsoDate | null {
  return simulatedToday;
}

/** Sostituisce l'orologio di sistema nei test (null = torna all'orologio vero). */
export function setNowProviderForTests(provider: (() => Date) | null): void {
  nowProvider = provider ?? (() => new Date());
}
