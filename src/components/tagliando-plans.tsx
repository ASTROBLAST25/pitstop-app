/**
 * Piani del tagliando nel modulo dell'intervento (v1.1, SPEC.md §6.2 S3), quando la categoria è
 * "Tagliando" e l'auto ha piani legati al tagliando.
 *
 * Dal 09/12/2026 (scelta dell'utente) un elenco unico, come la tendina della scheda Scadenze:
 * - "Piani del tagliando", che si apre e si chiude (aperta all'inizio; chiusa mostra "N piani
 *   spuntati"): il tagliando e i suoi piani divisi per parte. Già spuntati il tagliando, i piani
 *   "a ogni tagliando" e quelli "quando tocca" che toccano questa volta; accanto agli altri
 *   "quando tocca" l'ultima volta che sono stati fatti. Si toglie o si mette la spunta.
 * - "Altri piani": i lavori a parte, senza spunta.
 */
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { planBase } from '@/db/dues';
import type { PlanWithLastService } from '@/db/plans';
import type { IsoDate } from '@/domain/clock';
import { formatDate, formatKm } from '@/domain/format';
import { alternateDueNow } from '@/domain/standard-plans';
import { isInTagliando, partLabel, tagliandoParts } from '@/domain/tagliando';
import { useCategoryInfo } from '@/state/app-state';
import { SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

import { AppText, Card, CheckRow, Icon } from './ui';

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

function lastTimeText(plan: PlanWithLastService): string {
  const base = planBase(plan);
  if (!base) return "Non so quando è stato fatto l'ultima volta";
  return base.km !== null
    ? `Fatto l'ultima volta il ${formatDate(base.date)} a ${formatKm(base.km)}`
    : `Fatto l'ultima volta il ${formatDate(base.date)}`;
}

function subtitleOf(plan: PlanWithLastService, ctx: TagliandoContext): string | undefined {
  if (!plan.active) return 'Piano disattivato';
  if (plan.serviceSlot !== 'alterno') return undefined;
  return dueThisTime(plan, ctx) ? `Quando tocca · tocca questa volta` : `Quando tocca · ${lastTimeText(plan)}`;
}

export function TagliandoPlans({
  plans,
  selected,
  onToggle,
  ctx,
}: {
  /** I piani da mostrare (attivi, più quelli già collegati). */
  plans: readonly PlanWithLastService[];
  selected: readonly string[];
  onToggle: (id: string) => void;
  ctx: TagliandoContext;
}) {
  const palette = usePalette();
  const categoryOf = useCategoryInfo();
  const [open, setOpen] = useState(true);

  const heads = plans.filter((p) => p.serviceSlot === 'tagliando');
  const members = plans.filter((p) => isInTagliando(p.serviceSlot));
  const others = plans.filter((p) => p.serviceSlot === 'parte');
  const labelOf = (c: string) => categoryOf(c).label;
  const parts = tagliandoParts(
    members.map((plan) => ({ plan })),
    labelOf,
  );
  const ticked = [...heads, ...members].filter((p) => selected.includes(p.id)).length;

  const row = (plan: PlanWithLastService) => (
    <CheckRow
      key={plan.id}
      label={plan.name}
      subtitle={subtitleOf(plan, ctx)}
      checked={selected.includes(plan.id)}
      onToggle={() => onToggle(plan.id)}
    />
  );

  return (
    <>
      <Card style={{ gap: SPACING.xs }}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          accessibilityLabel={`Piani del tagliando, ${ticked} spuntati`}
          onPress={() => setOpen((v) => !v)}
          style={styles.header}>
          <View style={styles.flex}>
            <AppText variant="subtitle">Piani del tagliando</AppText>
            <AppText variant="caption">{ticked === 1 ? '1 piano spuntato' : `${ticked} piani spuntati`}</AppText>
          </View>
          <Icon name={open ? 'expand_less' : 'expand_more'} color={palette.textSecondary} />
        </Pressable>
        {open ? (
          <>
            <AppText variant="caption">
              Già spuntati quelli da fare questa volta: togli la spunta a quelli non fatti e mettila a quelli fatti in più. Le
              loro scadenze ripartono da questa data e da questi km.
            </AppText>
            {heads.map(row)}
            {parts.map((part) => (
              <View key={part.category}>
                <AppText variant="caption" style={styles.part}>
                  {partLabel(part.category, labelOf).toUpperCase()}
                </AppText>
                {part.items.map((item) => row(item.plan))}
              </View>
            ))}
          </>
        ) : null}
      </Card>

      {others.length > 0 ? (
        <Card style={{ gap: SPACING.xs }}>
          <AppText variant="subtitle">Altri piani</AppText>
          <AppText variant="caption">Lavori a parte: spuntali se li hai fatti nello stesso giorno.</AppText>
          {others.map((plan) => (
            <CheckRow
              key={plan.id}
              label={plan.name}
              subtitle={plan.active ? undefined : 'Piano disattivato'}
              checked={selected.includes(plan.id)}
              onToggle={() => onToggle(plan.id)}
            />
          ))}
        </Card>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  part: { fontWeight: '700', letterSpacing: 0.5, marginTop: SPACING.sm },
});
