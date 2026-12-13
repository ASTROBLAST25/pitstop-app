/**
 * "Tocca questa volta?" per i lavori "quando tocca" del tagliando, nel modulo dell'intervento
 * (v1.1, SPEC.md §6.2 S3): service-form spunta da solo quelli che toccano.
 *
 * Qui c'era anche il vecchio elenco «Piani del tagliando» del modulo, sostituito da «Cosa hai
 * fatto?» (domain/jobs.ts) e tolto il 13/12/2026 nella pulizia del codice.
 */
import { planBase } from '@/db/dues';
import type { PlanWithLastService } from '@/db/plans';
import type { IsoDate } from '@/domain/clock';
import { alternateDueNow } from '@/domain/standard-plans';

export interface TagliandoContext {
  /** Il piano "È il tagliando" dell'auto, per la regola "tocca questa volta". */
  tagliando: Pick<PlanWithLastService, 'intervalKm' | 'intervalMonths'> | null;
  /** Data e km dell'intervento che si sta registrando (null se non ancora validi). */
  service: { date: IsoDate; km: number } | null;
}

/** true se un piano "quando tocca" tocca a questo tagliando. */
export function dueThisTime(plan: PlanWithLastService, ctx: TagliandoContext): boolean {
  if (!ctx.tagliando || !ctx.service) return false;
  const base = planBase(plan);
  return alternateDueNow(
    { intervalKm: plan.intervalKm, intervalMonths: plan.intervalMonths, base: base ? { date: base.date, km: base.km } : null },
    ctx.tagliando,
    ctx.service,
  );
}
