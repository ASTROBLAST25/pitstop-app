/**
 * Letture del contachilometri e km attuali (SPEC.md §7.1).
 *
 * - Km attuali = i km più alti tra tutte le letture del veicolo.
 * - Una nuova lettura (data D, km K) deve essere coerente con le altre:
 *   K ≥ km di tutte le letture con data ≤ D, e K ≤ km di tutte le letture con data > D.
 *   Altrimenti il salvataggio è bloccato.
 * - Se la media rispetto alla lettura precedente supera 1.500 km al giorno, si chiede conferma.
 * - Date nel futuro non ammesse.
 */
import { differenceInCalendarDays } from 'date-fns';

import { fromIsoDate, type IsoDate } from './clock';
import { groupThousands, withArticle } from './format';

export type ReadingSource = 'iniziale' | 'manuale' | 'intervento' | 'rifornimento';

export interface Reading {
  id: string;
  date: IsoDate;
  km: number;
  /** true se l'utente ha confermato un salto grande con «Sì, sono giusti» (22/12/2026, P86). */
  confirmed?: boolean;
}

export const SUSPICIOUS_KM_PER_DAY = 1500;

export type ReadingCheck =
  | { ok: true; suspicious: null | { kmPerDay: number; previous: Reading } }
  | { ok: false; reason: 'futuro' | 'troppo-bassa' | 'troppo-alta'; message: string; conflict?: Reading };

/** Ordina per data e, a parità di data, per km. */
export function sortReadings<T extends Reading>(readings: readonly T[]): T[] {
  return [...readings].sort((a, b) => (a.date === b.date ? a.km - b.km : a.date < b.date ? -1 : 1));
}

/** Km attuali e data dell'ultima lettura (null se non ci sono letture). */
export function currentKm(readings: readonly Reading[]): { km: number; date: IsoDate } | null {
  if (readings.length === 0) return null;
  const sorted = sortReadings(readings);
  const last = sorted[sorted.length - 1];
  const maxKm = Math.max(...readings.map((r) => r.km));
  return { km: maxKm, date: last.date };
}

/**
 * Controlla se una lettura può essere salvata.
 * @param existing le letture già salvate del veicolo (quella in modifica viene esclusa tramite id)
 */
export function checkReading(existing: readonly Reading[], candidate: Reading, today: IsoDate): ReadingCheck {
  if (candidate.date > today) {
    return { ok: false, reason: 'futuro', message: 'La data non può essere nel futuro.' };
  }

  const others = existing.filter((r) => r.id !== candidate.id);
  const before = sortReadings(others.filter((r) => r.date <= candidate.date));
  const after = sortReadings(others.filter((r) => r.date > candidate.date));

  // A parità di km vince la lettura più recente: è quella che il modulo mostra come «Ultimo dato» (P70).
  const highestBefore = before.reduce<Reading | null>((best, r) => (best === null || r.km >= best.km ? r : best), null);
  if (highestBefore && candidate.km < highestBefore.km) {
    return {
      ok: false,
      reason: 'troppo-bassa',
      conflict: highestBefore,
      message:
        `${withArticle('Il', highestBefore.date)} risultano ${groupThousands(highestBefore.km)} km: ` +
        `una lettura successiva non può avere ${groupThousands(candidate.km)} km.`,
    };
  }

  const lowestAfter = after.reduce<Reading | null>((best, r) => (best === null || r.km < best.km ? r : best), null);
  if (lowestAfter && candidate.km > lowestAfter.km) {
    return {
      ok: false,
      reason: 'troppo-alta',
      conflict: lowestAfter,
      message:
        `${withArticle('Il', lowestAfter.date)} risultano ${groupThousands(lowestAfter.km)} km: ` +
        `una lettura precedente non può averne ${groupThousands(candidate.km)}.`,
    };
  }

  const previous = before.length > 0 ? before[before.length - 1] : null;
  if (previous) {
    const days = Math.max(1, differenceInCalendarDays(fromIsoDate(candidate.date), fromIsoDate(previous.date)));
    const kmPerDay = (candidate.km - previous.km) / days;
    if (kmPerDay > SUSPICIOUS_KM_PER_DAY) {
      return { ok: true, suspicious: { kmPerDay, previous } };
    }
  }

  return { ok: true, suspicious: null };
}
