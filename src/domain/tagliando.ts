/**
 * Il tagliando come gruppo (v1.1, SPEC.md §5.7 e §6.2 S5; idea dell'utente del 09/12/2026).
 *
 * - Nelle Scadenze, in cima alla Manutenzione, una voce "Tagliando" a tendina con dentro il
 *   tagliando e i piani "a ogni tagliando" e "quando tocca", divisi per parte (Olio e filtri,
 *   Impianto GPL, Freni…). Sotto, "Altra manutenzione" con i piani "a parte".
 * - La voce chiusa ha il colore del piano messo peggio (il "piano guida"); nella Home e nel
 *   widget il tagliando è una voce sola.
 * - Un'auto senza un piano attivo "È il tagliando" non ha il gruppo: tutto come prima.
 * - "Sistema il tagliando" non c'è più (v1.1, P50): i lavori "a ogni tagliando" seguono da soli
 *   l'intervallo del tagliando (db/plans.ts, syncEveryTimeIntervals).
 *
 * Solo calcoli: nessun accesso ai dati.
 */
import { compareDue, type DueStatus } from './schedule';
import type { ServiceSlot } from './standard-plans';

interface GroupablePlan {
  serviceSlot: ServiceSlot;
  category: string;
  position: number;
}

export interface GroupableDue {
  id: string;
  plan: GroupablePlan;
  status: DueStatus;
  date: string | null;
  kmLeft: number | null;
}

export interface TagliandoGroup<T extends GroupableDue> {
  /** Il piano "È il tagliando". */
  tagliando: T;
  /** I piani "a ogni tagliando" e "quando tocca", nell'ordine di urgenza. */
  members: T[];
  /**
   * Il piano messo peggio tra il tagliando e i suoi piani (escluse le voci da completare). Se il
   * tagliando è senza data e nessun suo lavoro è scaduto o in arrivo, il tagliando stesso: così il
   * gruppo è "Da completare" e non "OK" (v1.1, P50).
   */
  lead: T;
}

export function isInTagliando(slot: ServiceSlot): boolean {
  return slot === 'ogni' || slot === 'alterno';
}

/**
 * Divide i piani attivi (già in ordine di urgenza) tra il gruppo del tagliando e gli altri.
 * Il tagliando è il primo piano "È il tagliando" (per posizione); senza, nessun gruppo.
 */
export function groupTagliando<T extends GroupableDue>(plans: readonly T[]): { group: TagliandoGroup<T> | null; others: T[] } {
  const tagliando = [...plans]
    .filter((d) => d.plan.serviceSlot === 'tagliando')
    .sort((a, b) => a.plan.position - b.plan.position)[0];
  if (!tagliando) return { group: null, others: [...plans] };
  const members = plans.filter((d) => d !== tagliando && isInTagliando(d.plan.serviceSlot));
  const others = plans.filter((d) => d !== tagliando && !members.includes(d));
  const candidates = [tagliando, ...members].filter((d) => d.status !== 'da_completare').sort(compareDue);
  const worst = candidates[0] ?? tagliando;
  const lead = tagliando.status === 'da_completare' && worst.status === 'ok' ? tagliando : worst;
  return { group: { tagliando, members, lead }, others };
}

/** Ordine delle parti dentro la tendina; le altre categorie dopo, in ordine di nome. */
const PART_ORDER: readonly string[] = ['olio_filtri', 'impianto_gpl', 'impianto_diesel', 'candele', 'freni', 'tagliando'];

export interface TagliandoPart<T> {
  category: string;
  items: T[];
}

/** I piani del tagliando divisi per parte, nell'ordine di PART_ORDER (dentro ogni parte, l'ordine dato). */
export function tagliandoParts<T extends { plan: { category: string } }>(
  members: readonly T[],
  labelOf: (category: string) => string,
): TagliandoPart<T>[] {
  const byCategory = new Map<string, T[]>();
  for (const m of members) {
    const list = byCategory.get(m.plan.category) ?? [];
    list.push(m);
    byCategory.set(m.plan.category, list);
  }
  const rank = (c: string) => {
    const i = PART_ORDER.indexOf(c);
    return i < 0 ? PART_ORDER.length : i;
  };
  return [...byCategory.keys()]
    .sort((a, b) => rank(a) - rank(b) || labelOf(a).localeCompare(labelOf(b), 'it'))
    .map((category) => ({ category, items: byCategory.get(category) ?? [] }));
}

/** Nome della parte dentro la tendina: la categoria "Tagliando" lì si chiama "Controlli". */
export function partLabel(category: string, labelOf: (category: string) => string): string {
  return category === 'tagliando' ? 'Controlli' : labelOf(category);
}

interface SetupPlan {
  id: string;
  serviceSlot: ServiceSlot;
  position: number;
  intervalKm: number | null;
  templateItemKey?: string | null;
}

/**
 * Procedura guidata (v1.1, idea dell'utente del 09/12/2026): se c'è da chiedere il tagliando, i piani
 * "A ogni tagliando" ancora da completare non si chiedono: prendono la data (e i km) del tagliando.
 * - `plans`: i piani attivi del veicolo; `pending`: quelli da completare.
 * - Il tagliando è il primo piano "È il tagliando" per posizione, come nelle Scadenze.
 * - Un piano a km non segue un tagliando senza km (non avrebbe i km di partenza): si chiede a parte.
 */
export function setupTagliandoFollowers<T extends SetupPlan>(
  plans: readonly T[],
  pending: readonly T[],
): { tagliando: T | null; followers: T[] } {
  const tagliando = [...plans].filter((p) => p.serviceSlot === 'tagliando').sort((a, b) => a.position - b.position)[0];
  if (!tagliando || !pending.some((p) => p.id === tagliando.id)) return { tagliando: null, followers: [] };
  const followers = pending.filter(
    (p) => p.serviceSlot === 'ogni' && p.id !== tagliando.id && (p.intervalKm === null || tagliando.intervalKm !== null),
  );
  return { tagliando, followers };
}

/**
 * Quali piani chiede la procedura guidata (v1.1, decisioni dell'utente del 09/12/2026, SPEC P45 e P46).
 * - Prima configurazione di un'auto (`firstSetup`): solo il tagliando e la cinghia (voce
 *   "distribuzione", P48); gli altri piani restano da completare (si completano poi con «Completa ora»).
 * - «Completa ora»: tutti i piani da completare.
 * In tutti e due i casi i piani "A ogni tagliando" non si chiedono se si chiede il tagliando.
 * `pending` va dato nell'ordine delle domande.
 */
export function setupPlanQuestions<T extends SetupPlan>(
  plans: readonly T[],
  pending: readonly T[],
  firstSetup: boolean,
): { asked: T[]; tagliando: T | null; followers: T[] } {
  const { tagliando, followers } = setupTagliandoFollowers(plans, pending);
  const belt = pending.find((p) => p.templateItemKey === 'distribuzione' && p !== tagliando) ?? null;
  const asked = firstSetup
    ? [tagliando, belt].filter((p): p is T => p !== null)
    : pending.filter((p) => !followers.includes(p));
  return { asked, tagliando, followers };
}
