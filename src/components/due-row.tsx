/**
 * Elementi grafici delle scadenze: etichetta colorata dello stato, barra di avanzamento
 * e riga di elenco usata nella scheda Scadenze e nella Home (SPEC.md §6.2, S1 e S5).
 * Colori dello stato (etichetta e barra): rosso = scaduto, arancio = in arrivo / probabilmente raggiunto,
 * grigio = da completare, verde = OK. L'icona invece ha il colore dell'ambito (visuals.tsx).
 */
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { isNear, nextDueSummary, type Due, type NextDue, type TagliandoDue } from '@/db/dues';
import type { IsoDate } from '@/domain/clock';
import { deadlineTitle, doneVerb } from '@/domain/deadline';
import { formatDate, groupThousands } from '@/domain/format';
import { adminProgress, describeAdmin, describePlan, isTyreType, statusLabel, type DueStatus } from '@/domain/schedule';
import type { Palette } from '@/theme/colors';
import { RADIUS, SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

import { AppText, Button, Card, Icon } from './ui';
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
        <CategoryBubble category={due.plan.category} templateItemKey={due.plan.templateItemKey} icon={due.plan.icon} />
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

/** Cosa dice la voce "Tagliando": quanto manca al tagliando, o al piano messo peggio ("Filtro aria: scaduto…"). */
export function tagliandoSummary(due: TagliandoDue, today: IsoDate): string {
  const { lead, tagliando } = due.group;
  const text = describePlan(lead.schedule, today);
  return lead === tagliando ? text : `${lead.plan.name}: ${text}`;
}

/**
 * Il tagliando come voce sola (v1.1, SPEC.md §6.2 S1 e S5): colore e testo del piano messo peggio.
 * Nella Home porta alla scheda Scadenze con la tendina aperta; nelle Scadenze apre e chiude la tendina.
 */
export function TagliandoRow({
  due,
  today,
  compact = false,
  open,
  onPress,
}: {
  due: TagliandoDue;
  today: IsoDate;
  compact?: boolean;
  /** Solo nelle Scadenze: tendina aperta o chiusa. */
  open?: boolean;
  onPress: () => void;
}) {
  const palette = usePalette();
  const { tagliando, members } = due.group;
  const summary = tagliandoSummary(due, today);
  const count = members.length + 1;
  const progress = due.status === 'da_completare' ? null : due.group.lead.schedule.progress;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={open === undefined ? undefined : { expanded: open }}
      accessibilityLabel={`Tagliando, ${count} lavori: ${statusLabel(due.status, { dueToday: due.group.lead.schedule.dueToday })}, ${summary}`}
      onPress={onPress}
      android_ripple={{ color: palette.surfaceAlt }}
      style={[styles.row, { borderBottomColor: palette.border }]}>
      <CategoryBubble category={tagliando.plan.category} templateItemKey={tagliando.plan.templateItemKey} icon={tagliando.plan.icon} />
      <View style={styles.text}>
        <View style={styles.titleRow}>
          <AppText style={styles.title} numberOfLines={2}>
            Tagliando
          </AppText>
          <StatusBadge status={due.status} dueToday={due.group.lead.schedule.dueToday} />
          {open !== undefined ? <Icon name={open ? 'expand_less' : 'expand_more'} color={palette.textSecondary} /> : null}
        </View>
        <AppText variant="caption" color={palette.text}>
          {summary}
        </AppText>
        {compact ? null : <AppText variant="caption">{`${count} lavori: ${open ? 'tocca per chiudere' : 'tocca per vederli'}`}</AppText>}
        {progress !== null && !compact ? <ProgressBar value={progress} status={due.status} /> : null}
      </View>
    </Pressable>
  );
}

/** Il pallino dello stato (v1.1, P43): rosso, arancio, grigio o verde, come l'etichetta. */
export function StatusDot({ status }: { status: DueStatus }) {
  const palette = usePalette();
  return <View style={[styles.dot, { backgroundColor: statusColor(status, palette) }]} />;
}

/** Dove porta il tocco su una voce: il tagliando alla sua pagina, il resto al dettaglio. */
export function openDue(due: NextDue, vehicleId: string): void {
  if (due.kind === 'tagliando') router.push({ pathname: '/tagliando/[vehicleId]', params: { vehicleId } });
  else if (due.kind === 'piano') router.push({ pathname: '/piano/[id]', params: { id: due.id } });
  else router.push({ pathname: '/scadenza/[id]', params: { id: due.id } });
}

/**
 * Riga compatta della scheda Scadenze (v1.1, SPEC.md P43): icona piccola, nome, sotto quanto manca
 * e la data ("tra 23 giorni · 01/01/2027 o tra 8.000 km"), a destra il pallino dello stato.
 * Niente etichetta e niente barra. Il tagliando ha la freccia: apre la sua pagina.
 */
export function DueLine({
  due,
  today,
  onPress,
  subtitle,
}: {
  due: NextDue;
  today: IsoDate;
  onPress: () => void;
  /** Testo sotto il nome al posto di quello calcolato (pagina del tagliando: "con il tagliando"). */
  subtitle?: string;
}) {
  const palette = usePalette();
  const title = due.kind === 'tagliando' ? 'Tagliando' : due.kind === 'piano' ? due.plan.name : deadlineTitle(due.deadline);
  const summary = subtitle ?? nextDueSummary(due, today);
  const dueToday = due.kind === 'tagliando' ? due.group.lead.schedule.dueToday : due.schedule.dueToday;
  const status = statusLabel(due.status, { feminine: due.kind === 'scadenza', dueToday });
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}: ${status}, ${summary}`}
      onPress={onPress}
      android_ripple={{ color: palette.surfaceAlt }}
      style={[styles.line, { borderBottomColor: palette.border }]}>
      {due.kind === 'scadenza' ? (
        <AdminBubble type={due.deadline.type} size={36} />
      ) : (
        <CategoryBubble
          category={due.kind === 'tagliando' ? due.group.tagliando.plan.category : due.plan.category}
          templateItemKey={due.kind === 'tagliando' ? due.group.tagliando.plan.templateItemKey : due.plan.templateItemKey}
          icon={due.kind === 'tagliando' ? due.group.tagliando.plan.icon : due.plan.icon}
          size={36}
        />
      )}
      <View style={styles.text}>
        <AppText style={styles.title} numberOfLines={2}>
          {title}
        </AppText>
        <AppText variant="caption">{summary}</AppText>
      </View>
      <StatusDot status={due.status} />
      {due.kind === 'tagliando' ? <Icon name="chevron_right" color={palette.textSecondary} /> : null}
    </Pressable>
  );
}

/** Il pulsante del riquadro «Prossima»: quello che chiude la voce (come nella sua pagina). */
function nextAction(due: NextDue, vehicleId: string): { label: string; onPress: () => void } {
  if (due.kind === 'tagliando') {
    return {
      label: 'Ho fatto il tagliando',
      onPress: () => router.push({ pathname: '/intervento/nuovo', params: { lavoro: due.id } }),
    };
  }
  if (due.kind === 'piano') {
    return {
      label: 'Ho fatto questo lavoro',
      onPress: () => router.push({ pathname: '/intervento/nuovo', params: { lavoro: due.id } }),
    };
  }
  const d = due.deadline;
  // Revisione stimata dall'immatricolazione: prima si conferma la data, nella sua pagina.
  if (d.isEstimated) return { label: 'Controlla la data', onPress: () => openDue(due, vehicleId) };
  if (isTyreType(d.type)) {
    return { label: 'Ho montato le gomme', onPress: () => router.push({ pathname: '/intervento/nuovo', params: { gomme: d.id } }) };
  }
  return { label: doneVerb(d.type).action, onPress: () => router.push({ pathname: '/scadenza/fatta/[id]', params: { id: d.id } }) };
}

/**
 * Il riquadro «Prossima» in cima alle Scadenze (v1.1, SPEC.md P49): la voce più urgente, con quanto
 * manca e la data. Se è vicina c'è il pulsante giusto ("Segna come pagata", "Ho fatto il tagliando"…);
 * se è lontana, "Fino ad allora è tutto a posto" (scelta dell'utente del 09/12/2026). Toccando la parte
 * in alto si apre la sua pagina. `children`: sotto, le altre scadute.
 */
export function NextDueCard({
  due,
  today,
  vehicleId,
  children,
}: {
  due: NextDue;
  today: IsoDate;
  vehicleId: string;
  children?: ReactNode;
}) {
  const palette = usePalette();
  const title = due.kind === 'tagliando' ? 'Tagliando' : due.kind === 'piano' ? due.plan.name : deadlineTitle(due.deadline);
  const summary = nextDueSummary(due, today);
  const dueToday = due.kind === 'tagliando' ? due.group.lead.schedule.dueToday : due.schedule.dueToday;
  const feminine = due.kind === 'scadenza';
  const near = isNear(due);
  const action = near ? nextAction(due, vehicleId) : null;
  return (
    // Colorato, il bordo è spesso 1,5: a un pixel sugli angoli arrotondati sembrava più sottile.
    <Card style={[{ gap: SPACING.md }, near ? { borderColor: statusColor(due.status, palette), borderWidth: 1.5 } : null]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${title}: ${statusLabel(due.status, { feminine, dueToday })}, ${summary}. Apri`}
        onPress={() => openDue(due, vehicleId)}
        style={styles.nextHead}>
        {due.kind === 'scadenza' ? (
          <AdminBubble type={due.deadline.type} size={48} />
        ) : (
          <CategoryBubble
            category={due.kind === 'tagliando' ? due.group.tagliando.plan.category : due.plan.category}
            templateItemKey={due.kind === 'tagliando' ? due.group.tagliando.plan.templateItemKey : due.plan.templateItemKey}
            icon={due.kind === 'tagliando' ? due.group.tagliando.plan.icon : due.plan.icon}
            size={48}
          />
        )}
        <View style={styles.text}>
          <View style={styles.titleRow}>
            <AppText variant="subtitle" style={styles.flex} numberOfLines={2}>
              {title}
            </AppText>
            <StatusBadge status={due.status} feminine={feminine} dueToday={dueToday} />
          </View>
          <AppText color={palette.text}>{summary}</AppText>
        </View>
        <Icon name="chevron_right" color={palette.textSecondary} />
      </Pressable>
      {action ? (
        <Button label={action.label} icon="check" onPress={action.onPress} />
      ) : (
        <AppText variant="caption">Fino ad allora è tutto a posto.</AppText>
      )}
      {children}
    </Card>
  );
}

const styles = StyleSheet.create({
  nextHead: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  flex: { flex: 1 },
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
  dot: { width: 12, height: 12, borderRadius: 6 },
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    paddingVertical: SPACING.sm + 2,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
});
