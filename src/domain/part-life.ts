/**
 * Quanto è durato un pezzo (SPEC.md P109): il testo sotto ogni intervento collegato a un lavoro.
 * - un intervento vecchio: i km e il tempo fino a quello dopo ("Durata: 31.000 km · 2 anni e 1 mese");
 * - il più recente: da quanto il pezzo è in uso ("In uso da 10.500 km · 10 mesi").
 * Tagliando e controlli non montano un pezzo: "Rifatto dopo …" e "Fatto … fa".
 */
import { differenceInMonths } from 'date-fns';

import { fromIsoDate, type IsoDate } from './clock';
import { formatKm } from './format';
import type { MaintenancePlan } from './plan';
import { daysBetween, monthsText, type PlanBase } from './schedule';

interface Moment {
  date: IsoDate;
  km: number | null;
}

/** "2 anni e 1 mese", "10 mesi", "12 giorni"; null se le date coincidono o sono al contrario. */
export function elapsedText(from: IsoDate, to: IsoDate): string | null {
  const days = daysBetween(from, to);
  if (days <= 0) return null;
  const total = differenceInMonths(fromIsoDate(to), fromIsoDate(from));
  if (total === 0) return days === 1 ? '1 giorno' : `${days} giorni`;
  const years = Math.trunc(total / 12);
  const months = total % 12;
  const yearsText = years === 1 ? '1 anno' : `${years} anni`;
  if (years === 0) return monthsText(months);
  return months === 0 ? yearsText : `${yearsText} e ${monthsText(months)}`;
}

/** "31.000 km · 2 anni e 1 mese"; i km mancano se non si sanno o non sono aumentati. */
function spanText(from: Moment, to: Moment): string | null {
  const km = from.km !== null && to.km !== null && to.km > from.km ? formatKm(to.km - from.km) : null;
  const parts = [km, elapsedText(from.date, to.date)].filter((p) => p !== null);
  return parts.length > 0 ? parts.join(' · ') : null;
}

/** Il tagliando e i «Controllo …» non sono pezzi che si consumano. */
function isCheck(plan: Pick<MaintenancePlan, 'name' | 'serviceSlot'>): boolean {
  return plan.serviceSlot === 'tagliando' || /^controll/i.test(plan.name.trim());
}

/**
 * I testi, nello stesso ordine di `history` (dal più recente). null dove non c'è niente da dire.
 * `base` è l'ultima volta del lavoro: se è stata scritta a mano dopo l'ultimo intervento, il pezzo
 * di quell'intervento è durato fino a lì.
 */
export function partLifeTexts(
  plan: Pick<MaintenancePlan, 'name' | 'serviceSlot'>,
  history: readonly Moment[],
  base: PlanBase | null,
  now: Moment,
): (string | null)[] {
  const check = isCheck(plan);
  return history.map((item, i) => {
    // Scritta a mano lo stesso giorno è lo stesso lavoro, anche con qualche km in più.
    const manual = base?.source === 'manuale' && base.date > item.date ? base : null;
    const next = i > 0 ? history[i - 1] : manual;
    const span = spanText(item, next ?? now);
    if (span === null) return null;
    if (next) return check ? `Rifatto dopo ${span}` : `Durata: ${span}`;
    return check ? `Fatto ${span} fa` : `In uso da ${span}`;
  });
}
