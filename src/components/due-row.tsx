/**
 * Elementi grafici delle scadenze: etichetta colorata dello stato, barra di avanzamento
 * e riga di elenco usata nella scheda Scadenze e nella Home (SPEC.md §6.2, S1 e S5).
 * Colori dello stato (etichetta e barra): rosso = scaduto, arancio = in arrivo / probabilmente raggiunto,
 * grigio = da completare, verde = OK. L'icona invece ha il colore dell'ambito (visuals.tsx).
 */
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import type { Due } from '@/db/dues';
import type { IsoDate } from '@/domain/clock';
import { deadlineTitle } from '@/domain/deadline';
import { formatDate, groupThousands } from '@/domain/format';
import { adminProgress, describeAdmin, describePlan, statusLabel, type DueStatus } from '@/domain/schedule';
import type { Palette } from '@/theme/colors';
import { RADIUS, SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

import { AppText } from './ui';
import { AdminBubble, CategoryBubble } from './visuals';

export function statusColor(status: DueStatus, palette: Palette): string {
  switch (status) {
    case 'scaduto':
      return palette.danger;
    case 'probabile':
    case 'in_arrivo':
      return palette.warning;
    case 'da_completare':
      return palette.muted;
    case 'ok':
      return palette.success;
  }
}

export function StatusBadge({ status, feminine, dueToday }: { status: DueStatus; feminine?: boolean; dueToday?: boolean }) {
  const palette = usePalette();
  const color = statusColor(status, palette);
  return (
    <View style={[styles.badge, { borderColor: color }]}>
      <AppText variant="caption" color={color} style={styles.badgeText}>
        {statusLabel(status, { feminine, dueToday })}
      </AppText>
    </View>
  );
}

export function ProgressBar({ value, status }: { value: number; status: DueStatus }) {
  const palette = usePalette();
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(value * 100) }}
      style={[styles.track, { backgroundColor: palette.surfaceAlt }]}>
      <View style={[styles.fill, { width: `${Math.round(value * 100)}%`, backgroundColor: statusColor(status, palette) }]} />
    </View>
  );
}

/** Dettagli sotto il nome: per i piani anche la scadenza a data e a km. */
function details(due: Due): string | null {
  if (due.kind === 'scadenza') {
    const d = due.deadline;
    return d.dueDate ? `Scadenza: ${formatDate(d.dueDate)}` : null;
  }
  const s = due.schedule;
  const parts: string[] = [];
  if (s.dueDate) parts.push(formatDate(s.dueDate));
  if (s.dueKm !== null) parts.push(`${groupThousands(s.dueKm)} km`);
  if (parts.length === 0) return null;
  let text = `Scade: ${parts.join(' o ')}`;
  if (s.estDueDate && s.estDueDate !== s.dueDate) text += ` · stima km: ${formatDate(s.estDueDate)}`;
  return text;
}

export function DueRow({ due, today, compact = false }: { due: Due; today: IsoDate; compact?: boolean }) {
  const palette = usePalette();
  const isPlan = due.kind === 'piano';
  const title = isPlan ? due.plan.name : deadlineTitle(due.deadline);
  const summary = isPlan
    ? describePlan(due.schedule, today)
    : describeAdmin(due.schedule, due.deadline.dueDate, today, due.deadline.isEstimated, due.deadline.type);
  const progress = isPlan
    ? due.status === 'da_completare'
      ? null
      : due.schedule.progress
    : adminProgress(due.deadline.dueDate, due.deadline.recurrenceMonths, today);
  const extra = compact ? null : details(due);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}: ${statusLabel(due.status, { feminine: !isPlan, dueToday: due.schedule.dueToday })}, ${summary}`}
      onPress={() =>
        isPlan
          ? router.push({ pathname: '/piano/[id]', params: { id: due.id } })
          : router.push({ pathname: '/scadenza/[id]', params: { id: due.id } })
      }
      android_ripple={{ color: palette.surfaceAlt }}
      style={[styles.row, { borderBottomColor: palette.border }]}>
      {isPlan ? (
        <CategoryBubble category={due.plan.category} templateItemKey={due.plan.templateItemKey} />
      ) : (
        <AdminBubble type={due.deadline.type} />
      )}
      <View style={styles.text}>
        <View style={styles.titleRow}>
          <AppText style={styles.title} numberOfLines={2}>
            {title}
          </AppText>
          <StatusBadge status={due.status} feminine={!isPlan} dueToday={due.schedule.dueToday} />
        </View>
        <AppText variant="caption" color={palette.text}>
          {summary}
        </AppText>
        {extra ? <AppText variant="caption">{extra}</AppText> : null}
        {progress !== null && !compact ? <ProgressBar value={progress} status={due.status} /> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  badge: { borderWidth: 1, borderRadius: RADIUS.pill, paddingHorizontal: SPACING.sm, paddingVertical: 1 },
  badgeText: { fontWeight: '600' },
  track: { height: 6, borderRadius: 3, overflow: 'hidden', marginTop: SPACING.xs },
  fill: { height: 6, borderRadius: 3 },
  row: {
    flexDirection: 'row',
    gap: SPACING.md,
    paddingVertical: SPACING.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  text: { flex: 1, gap: 2 },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: SPACING.sm },
  title: { flex: 1, fontWeight: '600' },
});
